"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DiscussionSession } from "@/lib/discussion-session";
import type { DiscussionAction, DiscussionReview, DiscussionView } from "@/lib/discussion";
import { LiveController, type AnalyzeFocus, type AnalyzeImageOptions, type LocalEvent, type ScreenImage } from "@/lib/live-controller";
import type { ThinkKind } from "@/lib/screen-debug";
import { initialLiveState, reduceLiveMessage, type LiveMessage, type LiveState, type Transcript } from "@/lib/protocol";
import { DesktopAudioCapture, type AudioSource, type DesktopAudioLevels } from "@/lib/desktop-audio";
import { isPrivateNote, reduceAnswerEntries, refinePrompt, type AnswerEntry, type RefineKind, type SessionStats } from "@/lib/desktop-answers";
import { desktopMessage, knowledgeSourcesOf, sessionTitle, setupPreferences, type DesktopSetup, isScreenOnly } from "@/lib/desktop-setup";
import { speechLanguageCodes } from "@/lib/streaming-speech-config";
import { storyEvidence, type Story } from "@/lib/story-bank";
import { repoDebugCode, repoDebugMap, repoEvidence, type RepoIndex } from "@/lib/repo-index";
import type { Preferences, Session, User } from "@/lib/types";

/** Knowledge kept on this device that answers may draw on, besides uploaded files. */
export type SessionKnowledge = { stories?: Story[]; repo?: RepoIndex | null };

/** What the session left behind, for the debrief: its answers, what was heard, and the saved session. */
export type SessionSnapshot = { discussion?: DiscussionReview; entries: AnswerEntry[]; transcripts: Transcript[]; session: Session | null };
type Callbacks = { onUser: (user: User) => void; onSession: (session: Session) => void; onEnded: (reason: string, stats: SessionStats, snapshot: SessionSnapshot) => void };

/** The session's controls. Every function is stable for the hook's lifetime, so polling children never restart. */
export type DesktopLiveActions = {
  discuss?(action: DiscussionAction | "dismiss"): void;
  /** Must be called from a click handler: capture permissions need the user's gesture. */
  start(setup: DesktopSetup, user: User, includeSystemAudio: boolean, knowledge?: SessionKnowledge): void;
  /** Change answer settings mid-session (format, length, coding help); the next answer uses them. */
  updatePreferences(patch: Partial<Preferences>): void;
  stop(): Promise<void>;
  answerLatest(fallbackText: string): boolean;
  /** A typed question: it is echoed into the transcript. */
  ask(text: string): void;
  /** Speech already in the transcript (a line the user picked): answered without echoing it again. */
  answerHeard(text: string): void;
  /** A one-tap follow-up (shorter, more detail, an example) on an answer. */
  refine(kind: RefineKind, question: string, selected: AnswerEntry): void;
  /** One screenshot, or the parts of a long question in the order they were added, with an optional typed note. */
  analyze(screen: ScreenImage | readonly ScreenImage[], focus?: AnalyzeFocus, options?: AnalyzeImageOptions): Promise<void>;
  /** The last Analyze's screens again, in Think mode, with a follow-up note (hidden test cases). */
  reanalyze(note: string, think: ThinkKind, title: string, selected: AnswerEntry): Promise<void>;
  setHeld(held: boolean): void;
  setAutoAnswer(on: boolean): void;
  setSource(source: AudioSource, on: boolean): void;
  sourceEnabled(source: AudioSource): boolean;
  levels(): DesktopAudioLevels;
  sourceProblems(): Partial<Record<AudioSource, string>>;
  clearEntries(): void;
};

export type DesktopLive = DesktopLiveActions & {
  discussion?: DiscussionView;
  state: LiveState;
  entries: AnswerEntry[];
  /** With auto-answer off: the question waiting for the Answer button. */
  pendingQuestion: string;
  running: boolean;
};

const NO_LEVELS: DesktopAudioLevels = { microphone: null, system: null };

export function useDesktopLive(callbacks: Callbacks, surface: "desktop" | "web" = "desktop"): DesktopLive {
  const [state, setState] = useState<LiveState>(initialLiveState);
  const [entries, setEntries] = useState<AnswerEntry[]>([]);
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [running, setRunning] = useState(false);
  const group = useRef<DiscussionSession | null>(null);
  const [discussion, setDiscussion] = useState<DiscussionView>();
  const controller = useRef<LiveController | null>(null);
  const capture = useRef<DesktopAudioCapture | null>(null);
  const preferences = useRef<Preferences>({});
  const mounted = useRef(true);
  const endedReported = useRef(false);
  // Counted from events rather than the visible history, which is capped and can be cleared.
  const stats = useRef({ startedAt: 0, answers: 0 });
  const latest = useRef(callbacks);
  useEffect(() => { latest.current = callbacks; }, [callbacks]);
  // Mirrors for the end-of-session snapshot, which is taken outside React's render.
  const entriesRef = useRef<AnswerEntry[]>([]);
  const transcriptsRef = useRef<Transcript[]>([]);
  const sessionRef = useRef<Session | null>(null);
  useEffect(() => { entriesRef.current = entries; }, [entries]);
  useEffect(() => { transcriptsRef.current = state.transcripts; }, [state.transcripts]);

  const reportEnd = useCallback((reason: string) => {
    if (endedReported.current) return;
    endedReported.current = true;
    const review = group.current?.review();
    group.current = null;
    controller.current = null; capture.current = null;
    setRunning(false);
    const { startedAt, answers } = stats.current;
    latest.current.onEnded(reason, { answers, seconds: startedAt ? (Date.now() - startedAt) / 1000 : 0 },
      { discussion: review, entries: entriesRef.current.filter(entry => !isPrivateNote(entry.answer)), transcripts: transcriptsRef.current, session: sessionRef.current });
  }, []);

  const notify = useCallback((event: LiveMessage | LocalEvent) => {
    if (!mounted.current) return;
    if (event.type === "local") {
      if (event.level) return; // The toolbar reads levels straight from the capture.
      if (event.pendingQuestion !== undefined) { setPendingQuestion(event.pendingQuestion); return; }
      const error = event.error === undefined ? undefined : desktopMessage(event.error);
      setState(current => ({
        ...current,
        ...(event.phase ? { phase: event.phase } : {}),
        ...(event.phase === "ended" || event.phase === "reconnecting" ? { answering: false, generation: null } : {}),
        ...(event.detail !== undefined ? { detail: event.detail } : {}),
        ...(error !== undefined ? { error } : {}),
      }));
      if (event.phase === "ended") reportEnd(error || "");
      return;
    }
    if (event.type === "question") setPendingQuestion("");
    if (event.type === "answer_complete" && !isPrivateNote(event.answer)) stats.current = { ...stats.current, answers: stats.current.answers + 1 };
    setEntries(current => reduceAnswerEntries(current, event));
    setState(current => reduceLiveMessage(current, event));
  }, [reportEnd]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; void controller.current?.stop(); controller.current = null; capture.current = null; };
  }, []);

  const actions = useMemo<DesktopLiveActions>(() => ({
    discuss(action) {
      if (action === "dismiss") group.current?.dismiss();
      else void group.current?.suggest(action);
    },
    start(setup, user, includeSystemAudio, knowledge = {}) {
      const web = surface === "web";
      if (controller.current || (web && isScreenOnly(setup))) return;
      if (web) includeSystemAudio = false;
      const stories = knowledge.stories ?? [];
      const repo = knowledge.repo ?? null;
      endedReported.current = false;
      stats.current = { startedAt: Date.now(), answers: 0 };
      setState({ ...initialLiveState, phase: "capturing", detail: "Starting your audio…" });
      setEntries([]); setPendingQuestion(""); setRunning(true);
      sessionRef.current = null; entriesRef.current = []; transcriptsRef.current = [];
      const live = new LiveController(notify, session => { sessionRef.current = session; latest.current.onSession(session); }, usage => latest.current.onUser(usage));
      preferences.current = setupPreferences(setup, user.preferences, { stories: stories.length, repo: repo !== null });
      live.setPreferences(preferences.current);
      controller.current = live;
      setDiscussion(undefined);
      if (setup.sessionType === "group_discussion") {
        const discussion = new DiscussionSession(setup, includeSystemAudio, {
          notify, change: setDiscussion,
          save: (id, question, answer, started) => live.saveDiscussionTurn(id, question, answer, started),
          fail: error => { notify({ type: "local", phase: "ended", error }); void live.stop(); },
        }, web);
        group.current = discussion;
        void live.start("microphone", sessionTitle(setup, surface), setup.saveSessions, { browserTransport: true, keepListeningInBackground: !web, discussion });
        return;
      }
      if (isScreenOnly(setup)) {
        // MCQ: screenshots only. Nothing listens, no timer; each answered screenshot uses one minute.
        setState({ ...initialLiveState, phase: "capturing", detail: "" });
        void live.start("microphone", sessionTitle(setup), setup.saveSessions, { screenOnly: true });
        return;
      }
      // No await before start(): the capture below is created inside this click's gesture.
      void live.start("microphone", sessionTitle(setup, surface), setup.saveSessions, {
        speechLanguages: speechLanguageCodes(setup.speechLanguage),
        streamingMicrophone: true, browserTransport: true, keepListeningInBackground: !web,
        autoAnswer: setup.autoAnswer, knowledgeSources: knowledgeSourcesOf(setup), resumeSourceIds: setup.resumeId ? [setup.resumeId] : [],
        extraEvidence: stories.length || repo ? question => [...storyEvidence(stories, question), ...repoEvidence(repo, question)] : undefined,
        // Analyze on a bug reads the opened repository: its map always, and the code the error points to in Think mode.
        screenRepo: repo ? { map: repoDebugMap(repo), code: (terms, question) => repoDebugCode(repo, terms, question) } : undefined,
        createCapture: (onPacket, onEnded) => {
          const audio = new DesktopAudioCapture(onPacket, onEnded, { microphoneId: setup.microphoneId || undefined, includeMicrophone: true, includeSystem: includeSystemAudio });
          capture.current = audio;
          return audio;
        },
      });
    },
    async stop() { await controller.current?.stop(); },
    answerLatest: fallbackText => controller.current?.answerLatest(fallbackText) ?? false,
    ask: text => controller.current?.askQuestion(text),
    answerHeard: text => controller.current?.askQuestion(text, false),
    refine: (kind, question, selected) => controller.current?.askQuestion(refinePrompt(kind, question), false, true, selected),
    analyze: async (screen, focus, options) => { await controller.current?.analyzeImage(screen, focus, options); },
    reanalyze: async (note, think, title, selected) => { await controller.current?.reanalyze(note, think, title, selected); },
    updatePreferences: patch => {
      preferences.current = { ...preferences.current, ...patch };
      controller.current?.setPreferences(preferences.current);
    },
    setHeld: held => controller.current?.setAnswerLocked(held),
    setAutoAnswer: on => { controller.current?.setAutoAnswer(on); if (on) setPendingQuestion(""); },
    setSource: (source, on) => group.current ? group.current.setSource(source, on) : capture.current?.setEnabled(source, on),
    sourceEnabled: source => capture.current?.isEnabled(source) ?? true,
    levels: () => group.current?.levels() ?? capture.current?.levels() ?? NO_LEVELS,
    sourceProblems: () => ({ ...(capture.current?.problems ?? {}) }),
    clearEntries: () => setEntries([]),
  }), [notify, surface]);

  return { ...actions, discussion, state, entries, pendingQuestion, running };
}
