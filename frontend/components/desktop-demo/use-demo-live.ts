"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { initialLiveState, type LiveState, type Transcript } from "@/lib/protocol";
import { MAX_ANSWER_ENTRIES, type AnswerEntry, type SessionStats } from "@/lib/desktop-answers";
import type { AudioSource } from "@/lib/desktop-audio";
import { answerChunks, buildDemoScript, demoClipSeconds, demoLevel, demoRefine, demoReply, demoRoundMs, DEMO_TIMING, type DemoReply, type DemoSpeaker, type DemoStep } from "@/lib/desktop-demo";
import { DEMO_ANSWERS, DEMO_LINES } from "@/lib/desktop-demo-script";
import type { DesktopLive, DesktopLiveActions } from "@/components/desktop/use-desktop-live";

/**
 * A scripted live session for the home page preview. It implements the same DesktopLive surface as
 * useDesktopLive, so the real overlay renders it, but no microphone, network or AI is involved.
 * Time runs on its own clock, which stands still while the preview is off screen or the tab is hidden.
 */
const TICK_MS = 50;
/** Caps one tick, so a throttled background tab resumes where it was instead of jumping ahead. */
const MAX_TICK_MS = 120;
/** The conversation repeats, so the transcript keeps only its latest lines (the panel shows 30). */
const MAX_TRANSCRIPTS = 60;

type Task = { at: number; run: () => void; stream?: string };
type Flags = { held: boolean; autoAnswer: boolean; sources: Record<AudioSource, boolean> };
type Options = { paused: boolean; onEnded: (stats: SessionStats) => void };

export type DemoLive = {
  live: DesktopLive; speaker: DemoSpeaker | null; begin(): void;
  /** Where the call clip should be right now (seconds), so whoever talks in it matches the transcript. */
  clipSeconds(): number;
};

const STARTING: LiveState = { ...initialLiveState, phase: "capturing", detail: "Starting your audio…" };
const FRESH_FLAGS: Flags = { held: false, autoAnswer: true, sources: { microphone: true, system: true } };

export function useDemoLive({ paused, onEnded }: Options): DemoLive {
  const [state, setState] = useState<LiveState>(initialLiveState);
  const [entries, setEntries] = useState<AnswerEntry[]>([]);
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [running, setRunning] = useState(false);
  const [speaker, setSpeaker] = useState<DemoSpeaker | null>(null);

  const clock = useRef(0);
  const tasks = useRef<Task[]>([]);
  const flags = useRef<Flags>(FRESH_FLAGS);
  const speaking = useRef<DemoSpeaker | null>(null);
  const pending = useRef("");
  const streaming = useRef<string | null>(null);
  const counter = useRef(0);
  const answered = useRef(0);
  const pausedRef = useRef(paused);
  const endedRef = useRef(onEnded);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  useEffect(() => { endedRef.current = onEnded; }, [onEnded]);

  // One interval drives the whole script while a session runs.
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = Math.min(now - last, MAX_TICK_MS);
      last = now;
      if (pausedRef.current || document.hidden) return;
      clock.current += elapsed;
      while (tasks.current.length && tasks.current[0].at <= clock.current) {
        const [task, ...rest] = tasks.current;
        tasks.current = rest;
        task.run();
      }
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [running]);

  const session = useMemo(() => {
    /** Run at script time `at`. Same-time tasks run in the order they were added. */
    const scheduleAt = (at: number, run: () => void, stream?: string) => {
      tasks.current = [...tasks.current, { at, run, stream }].sort((a, b) => a.at - b.at);
    };
    const schedule = (delay: number, run: () => void, stream?: string) => scheduleAt(clock.current + delay, run, stream);
    const setSpeaking = (next: DemoSpeaker | null) => {
      if (speaking.current === next) return;
      speaking.current = next;
      setSpeaker(next);
    };
    const queue = (text: string) => { pending.current = text; setPendingQuestion(text); };
    const upsertTranscript = (turn: Transcript) => setState(current => ({
      ...current,
      transcripts: current.transcripts.some(item => item.id === turn.id)
        ? current.transcripts.map(item => item.id === turn.id ? turn : item)
        : [...current.transcripts, turn].slice(-MAX_TRANSCRIPTS),
    }));

    /** Stream an answer into the card. Like the live service, a new request cancels one still streaming. */
    const answer = (reply: DemoReply) => {
      const cancelled = streaming.current;
      if (cancelled) {
        tasks.current = tasks.current.filter(task => task.stream !== cancelled);
        setEntries(current => current.filter(entry => entry.id !== cancelled));
      }
      counter.current += 1;
      const id = `demo-${counter.current}`;
      streaming.current = id;
      queue("");
      setEntries(current => [...current, { id, question: reply.question, answer: "", done: false }].slice(-MAX_ANSWER_ENTRIES));
      const chunks = answerChunks(reply.answer);
      chunks.forEach((chunk, index) => schedule(DEMO_TIMING.firstTokenMs + index * DEMO_TIMING.chunkMs,
        () => setEntries(current => current.map(entry => entry.id === id && !entry.done ? { ...entry, answer: entry.answer + chunk } : entry)), id));
      schedule(DEMO_TIMING.firstTokenMs + chunks.length * DEMO_TIMING.chunkMs, () => {
        streaming.current = null;
        answered.current += 1;
        setEntries(current => current.map(entry => entry.id === id ? { ...entry, answer: reply.answer, done: true } : entry));
      }, id);
    };

    /** `round` counts repeats of the conversation, so each round's lines are new transcript lines. */
    const runStep = (step: DemoStep, round: number) => {
      switch (step.type) {
        case "listening":
          setState(current => ({ ...current, phase: "listening", detail: "" }));
          return;
        case "speech":
          setSpeaking(step.final ? null : step.role);
          upsertTranscript({ id: `line-${round}-${step.line}`, role: step.role, text: step.text, final: step.final });
          return;
        case "ask": {
          const { held, autoAnswer } = flags.current;
          if (autoAnswer && !held) answer({ question: DEMO_ANSWERS[step.answer].question, answer: DEMO_ANSWERS[step.answer].answer });
          else queue(DEMO_LINES[step.line].text); // The Answer button lights up, as in the app.
        }
      }
    };

    /**
     * Queue one round of the conversation from script time `start`, and the next round where it ends.
     * Only the first round waits for the audio to start; later ones carry straight on, so each
     * exchange keeps lining up with one loop of the call clip.
     */
    const playRound = (round: number, start: number) => {
      const script = buildDemoScript();
      const skip = round === 0 ? 0 : DEMO_TIMING.startup;
      script.filter(step => round === 0 || step.type !== "listening")
        .forEach(step => scheduleAt(start + step.at - skip, () => runStep(step, round)));
      const end = start + demoRoundMs(script) + DEMO_TIMING.startup - skip;
      scheduleAt(end, () => playRound(round + 1, end));
    };

    const begin = () => {
      clock.current = 0; counter.current = 0; answered.current = 0;
      streaming.current = null; speaking.current = null; pending.current = "";
      flags.current = FRESH_FLAGS;
      tasks.current = [];
      playRound(0, 0);
      setState(STARTING); setEntries([]); setPendingQuestion(""); setSpeaker(null); setRunning(true);
    };

    const actions: DesktopLiveActions = {
      start: () => begin(),
      async stop() {
        const seconds = clock.current / 1000;
        tasks.current = []; streaming.current = null;
        setSpeaking(null); setRunning(false);
        setState(current => ({ ...current, phase: "ended" }));
        endedRef.current({ answers: answered.current, seconds });
      },
      answerLatest: fallbackText => {
        const text = pending.current || fallbackText;
        if (!text.trim()) return false;
        answer(demoReply(text));
        return true;
      },
      ask: text => {
        if (!text.trim()) return;
        counter.current += 1;
        upsertTranscript({ id: `typed-${counter.current}`, role: "interviewer", text: text.trim(), final: true });
        answer(demoReply(text));
      },
      answerHeard: text => answer(demoReply(text)),
      refine: (kind, question) => answer(demoRefine(kind, question)),
      // The overlay only calls this inside the desktop app; the preview shows its "desktop app" note instead.
      analyze: async () => undefined,
      reanalyze: async () => undefined,
      // Answer settings changed from the live menu: the scripted answers stay as written.
      updatePreferences: () => undefined,
      setHeld: held => { flags.current = { ...flags.current, held }; },
      setAutoAnswer: on => { flags.current = { ...flags.current, autoAnswer: on }; if (on) queue(""); },
      setSource: (source, on) => { flags.current = { ...flags.current, sources: { ...flags.current.sources, [source]: on } }; },
      sourceEnabled: source => flags.current.sources[source],
      levels: () => {
        const { sources } = flags.current;
        return {
          microphone: sources.microphone ? demoLevel(speaking.current === "user") : 0,
          system: sources.system ? demoLevel(speaking.current === "interviewer") : 0,
        };
      },
      sourceProblems: () => ({}),
      clearEntries: () => setEntries([]),
    };
    return { actions, begin, clipSeconds: () => demoClipSeconds(clock.current) };
  }, []);

  return { live: { ...session.actions, state, entries, pendingQuestion, running }, speaker, begin: session.begin, clipSeconds: session.clipSeconds };
}
