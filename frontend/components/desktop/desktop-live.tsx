"use client";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ImagePlus, Layers, Loader2, MessageSquare, Mic, MicOff, Minus, Monitor, MonitorOff, MoreVertical, MousePointerClick, Move, ScanSearch, ScrollText, Send, Sparkles, X } from "lucide-react";
import { desktopBridge, isDesktopApp, type DesktopShortcut, type ShortcutName, type ShortcutStatus } from "@/lib/desktop-bridge";
import { HIDDEN_TESTS_NOTE, STILL_BROKEN_NOTE, stepEntry, type AnswerEntry, type RefineKind } from "@/lib/desktop-answers";
import { DiscussionCard } from "./discussion-card";
import { shortcutAvailability, shortcutFromKey, shortcutLabel } from "@/lib/desktop-shortcuts";
import { CODING_HELP_OPTIONS, DELIVERY_OPTIONS, LENGTH_OPTIONS, isScreenOnly, type DesktopSetup } from "@/lib/desktop-setup";
import type { AnalyzeFocus, ScreenImage } from "@/lib/live-controller";
import { addScreenPart, fitScreenParts, freshParts, MAX_SCREEN_PARTS, type ScreenPart } from "@/lib/screen-parts";
import { walkthroughPrompt, type RepoIndex } from "@/lib/repo-index";
import type { User } from "@/lib/types";
import { DesktopAnswerCard, TEXT_SCALE } from "./desktop-answer-card";
import { DesktopBubble } from "./desktop-bubble";
import { LiveTimer, LiveWave, useAudioStatus } from "./desktop-live-meters";
import { DesktopShortcutsHelp } from "./desktop-shortcuts-help";
import { DesktopTranscript } from "./desktop-transcript";
import { BrandMark } from "./desktop-ui";
import type { DesktopLive as LiveSession } from "./use-desktop-live";

type Props = {
  live: LiveSession;
  user: User;
  setup: DesktopSetup;
  web?: boolean;
  overlayWidth?: number;
  onOverlayWidth?: (width: number) => void;
  /** Which global shortcuts the desktop app registered for this session; null in a browser preview. */
  shortcutStatus: ShortcutStatus | null;
  platform: string;
  /** The home page preview: it opens with these and never reads or saves the app's overlay sizes. */
  preview?: OverlayPreview;
  /** The code repository opened for this session, if any (Repo mode). */
  repo?: RepoIndex | null;
};
type OverlayPrefs = { bodyHeight: number; opacity: number; textScale: number };
export type OverlayPreview = {
  transcriptOpen: boolean; bodyHeight: number; textScale: number;
  /** The answer card's starting opacity, in percent (the Opacity slider). */
  opacity?: number;
  /** How much the page scales the window (CSS transform), so the resize handle keeps up with the pointer. */
  scale?: number;
};

const OVERLAY_KEY = "iw.desktop.overlay.v1";
const END_CONFIRM_MS = 3000;
const NOTICE_MS = 5000;
/** A scroll shortcut moves the answer by this share of its visible height. */
const SCROLL_FRACTION = 0.7;
const MIN_SCROLL_PX = 80;
const WINDOW_SHORTCUTS: ReadonlySet<ShortcutName> = new Set(["toggle-window", "click-through"]);
export const OVERLAY_WIDTH = { min: 520, max: 1100, initial: 720 } as const;
const BODY_HEIGHT = { min: 140, max: 720, initial: 300 } as const;
/** The Opacity slider's lowest setting (desktop-answer-card.tsx). */
const MIN_OPACITY = 35;
const DEFAULT_PREFS: OverlayPrefs = { bodyHeight: BODY_HEIGHT.initial, opacity: 100, textScale: TEXT_SCALE.initial };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value)));
/** The option after `value`, wrapping round: the live menu cycles answer settings with one click each. */
function nextOption<T extends string>(options: ReadonlyArray<{ value: T; label: string }>, value: T): { value: T; label: string } {
  const index = options.findIndex(option => option.value === value);
  return options[(index + 1) % options.length];
}
const labelOf = <T extends string>(options: ReadonlyArray<{ value: T; label: string }>, value: T) => options.find(option => option.value === value)?.label ?? value;

function readOverlayPrefs(): OverlayPrefs {
  try {
    const saved = JSON.parse(window.localStorage.getItem(OVERLAY_KEY) || "{}") as Record<string, unknown>;
    return {
      bodyHeight: clamp(Number(saved.bodyHeight) || BODY_HEIGHT.initial, BODY_HEIGHT.min, BODY_HEIGHT.max),
      opacity: clamp(Number(saved.opacity) || 100, MIN_OPACITY, 100),
      textScale: clamp(Number(saved.textScale) || TEXT_SCALE.initial, TEXT_SCALE.min, TEXT_SCALE.max),
    };
  } catch { return DEFAULT_PREFS; }
}

function previewPrefs(preview: OverlayPreview): OverlayPrefs {
  return {
    bodyHeight: clamp(preview.bodyHeight, BODY_HEIGHT.min, BODY_HEIGHT.max),
    opacity: clamp(preview.opacity ?? DEFAULT_PREFS.opacity, MIN_OPACITY, 100),
    textScale: clamp(preview.textScale, TEXT_SCALE.min, TEXT_SCALE.max),
  };
}

export function DesktopLiveOverlay({ live, user, setup, web = false, overlayWidth = OVERLAY_WIDTH.initial, onOverlayWidth, shortcutStatus, platform, preview, repo = null }: Props) {
  const bridge = useMemo(() => desktopBridge(), []);
  // The overlay only mounts in the browser (after sign-in), so reading the window and storage here is safe.
  const inApp = useMemo(() => isDesktopApp(), []);
  const isPreview = preview !== undefined;
  const [prefs, setPrefs] = useState<OverlayPrefs>(() => preview ? previewPrefs(preview) : web ? DEFAULT_PREFS : readOverlayPrefs());
  useEffect(() => {
    if (isPreview || web) return;
    try { window.localStorage.setItem(OVERLAY_KEY, JSON.stringify(prefs)); } catch { /* A per-device convenience only. */ }
  }, [prefs, isPreview, web]);
  const group = setup.sessionType === "group_discussion";
  const [glance, setGlance] = useState(setup.glance);
  const [autoAnswer, setAutoAnswer] = useState(setup.autoAnswer);
  const [delivery, setDelivery] = useState(setup.delivery);
  const [length, setLength] = useState(setup.length);
  const [codingHelp, setCodingHelp] = useState(setup.codingHelp);
  const [held, setHeld] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState("");
  const [transcriptOpen, setTranscriptOpen] = useState(preview?.transcriptOpen ?? false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  // Parts of a long question, added while scrolling (Ctrl+Alt+S); Analyze answers from all of them.
  const [parts, setParts] = useState<ScreenPart[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [notice, setNotice] = useState("");
  const [dismissedError, setDismissedError] = useState("");
  const [sources, setSources] = useState({ microphone: true, system: true });
  const [clickThrough, setClickThrough] = useState(false);
  // Minimized to the round logo: the number of answers at that moment, so new ones show as a badge. The
  // session keeps listening and answering; everything stays mounted underneath.
  const [minimizedAt, setMinimizedAt] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const resize = useRef<{ id: number; x: number; y: number; width: number; height: number } | null>(null);
  const audio = useAudioStatus(live.levels, live.sourceProblems);

  const { state, entries, pendingQuestion } = live;
  const listening = state.phase === "listening";
  const latestSpeech = [...state.transcripts].reverse().find(turn => turn.text.trim())?.text || "";

  /** "Ctrl+Alt+A" when that shortcut works this session, else "". */
  // An MCQ test only reads the screen: no audio controls, Answer, Chat, transcript or timer.
  const screenOnly = isScreenOnly(setup);
  const keyFor = (name: ShortcutName) => {
    if (web) return "";
    const works = inApp ? shortcutAvailability(name, shortcutStatus) === "on" : !WINDOW_SHORTCUTS.has(name);
    return works ? shortcutLabel(name, platform) : "";
  };
  const withKey = (text: string, name: ShortcutName) => { const keys = keyFor(name); return keys ? `${text} (${keys})` : text; };
  // Click-through needs its shortcut: with the window ignoring clicks, it is the only way back.
  const canClickThrough = inApp && shortcutAvailability("click-through", shortcutStatus) === "on";

  /** An explicit request: show its answer, even if the user was holding or paging back. */
  function showNextAnswer() {
    setSelected(null);
    if (held) { setHeld(false); live.setHeld(false); }
  }
  function answerNow() {
    showNextAnswer();
    if (!live.answerLatest(latestSpeech)) setNotice("Nothing heard yet. Ask out loud, or use Chat to type a question.");
  }
  /** Add the current screen as one part of a long question; the user scrolls and adds the next. */
  async function addScreen() {
    if (analyzing || capturing) return;
    if (!inApp) { setNotice("Analyze reads your screen, so it works in the desktop app."); return; }
    const current = freshParts(parts, Date.now());
    const analyzeKey = keyFor("analyze") || "Analyze";
    if (current.length >= MAX_SCREEN_PARTS) { setParts(current); setNotice(`${MAX_SCREEN_PARTS} screens is the most for one question. Press ${analyzeKey} to answer from them.`); return; }
    setCapturing(true);
    try {
      const screen = await bridge.captureScreen();
      if (!screen) { setNotice("Your screen couldn’t be captured. Check screen-recording permission and try again."); return; }
      const next = addScreenPart(current, screen, Date.now());
      setParts(next.parts);
      if (!next.added) setNotice("This screen looks the same as the last part. Scroll to the next part, then add it.");
      else if (next.parts.length >= MAX_SCREEN_PARTS) setNotice(`Screen ${next.parts.length} added, the most for one question. Press ${analyzeKey} to answer.`);
    } finally { setCapturing(false); }
  }
  /**
   * Answer from the screen: on its own, or as the last part after the added parts. A part identical to
   * the one before it (the screen did not move) is sent once.
   */
  async function analyze(focus: AnalyzeFocus = "solve") {
    if (analyzing || capturing) return;
    if (!inApp) { setNotice("Analyze reads your screen, so it works in the desktop app."); return; }
    setAnalyzing(true); showNextAnswer();
    try {
      const added = freshParts(parts, Date.now());
      const screen = await bridge.captureScreen();
      if (!screen && !added.length) { setNotice("Your screen couldn’t be captured. Check screen-recording permission and try again."); return; }
      await sendScreens((screen ? addScreenPart(added, screen, Date.now()).parts : added).map(part => ({ image: part.image, mime: part.mime })), focus);
    } finally { setAnalyzing(false); }
  }
  /** One screen, or the parts fitted together, to the AI with an optional typed note. */
  async function sendScreens(all: ScreenImage[], focus: AnalyzeFocus, note?: string) {
    setParts([]);
    const options = note ? { note } : undefined;
    if (all.length === 1) { await live.analyze(all[0], focus, options); return; }
    const fitted = await fitScreenParts(all);
    if (!fitted) { setNotice("These screens are too large to send together. Add fewer parts and try again."); return; }
    await live.analyze(fitted, focus, options);
  }
  /** Chat with screens attached: the attached screens and the typed message go together. */
  async function sendAttached(note: string) {
    const attached = freshParts(parts, Date.now());
    if (!attached.length) { setParts([]); showNextAnswer(); live.ask(note); return; }
    setAnalyzing(true); showNextAnswer();
    try { await sendScreens(attached.map(part => ({ image: part.image, mime: part.mime })), "solve", note); } finally { setAnalyzing(false); }
  }
  function clearParts() { setParts([]); setNotice("Added screens cleared."); }
  function cycleDelivery() {
    const next = nextOption(DELIVERY_OPTIONS, delivery);
    setDelivery(next.value); live.updatePreferences({ response_delivery: next.value }); setNotice(`Answer format: ${next.label}. The next answer uses it.`);
  }
  function cycleLength() {
    const next = nextOption(LENGTH_OPTIONS, length);
    setLength(next.value); live.updatePreferences({ answer_style: next.value }); setNotice(`Answer length: ${next.label}. The next answer uses it.`);
  }
  function cycleCodingHelp() {
    const next = nextOption(CODING_HELP_OPTIONS, codingHelp);
    setCodingHelp(next.value); live.updatePreferences({ coding_help: next.value }); setNotice(`Coding help: ${next.label}. The next coding answer uses it.`);
  }
  function explainScreen() { setMenuOpen(false); void analyze("explain"); }
  function repoWalkthrough() {
    if (!repo) return;
    setMenuOpen(false); showNextAnswer(); live.answerHeard(walkthroughPrompt(repo));
  }
  function sendChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = chatText.trim();
    if (!text || analyzing) return;
    setChatText("");
    if (parts.length) { void sendAttached(text); return; }
    showNextAnswer(); live.ask(text);
  }
  function answerLine(text: string) { showNextAnswer(); live.answerHeard(text); }
  function refine(kind: RefineKind, entry: AnswerEntry) {
    const { question } = entry;
    showNextAnswer();
    // Hidden test cases: the same screens again, in Think mode, rather than a text follow-up without them.
    if (kind === "hidden") { void live.reanalyze(HIDDEN_TESTS_NOTE, "coding_problem", `Hidden tests: ${question}`.slice(0, 200), entry); return; }
    // A fix that did not work: the screen as it is now (the new error), in Think mode, with all the code seen so far.
    if (kind === "next" && inApp) { void stillBroken(entry); return; }
    live.refine(kind, question, entry);
  }
  async function stillBroken(entry: AnswerEntry) {
    const { question } = entry;
    if (analyzing || capturing) return;
    setAnalyzing(true);
    try {
      const screen = await bridge.captureScreen();
      if (!screen) { live.refine("next", question, entry); return; }
      await live.analyze({ image: screen.image, mime: screen.mime }, "solve", { selected: entry, note: STILL_BROKEN_NOTE, think: "debug", title: `Still broken: ${question}`.slice(0, 200) });
    } finally { setAnalyzing(false); }
  }
  function scrollAnswer(direction: 1 | -1) {
    const element = body.current;
    if (element) element.scrollBy({ top: direction * Math.max(MIN_SCROLL_PX, element.clientHeight * SCROLL_FRACTION), behavior: "smooth" });
  }
  function toggleSource(source: "microphone" | "system") {
    const next = !sources[source];
    live.setSource(source, next);
    setSources(current => ({ ...current, [source]: next }));
  }
  function toggleHeld() { const next = !held; setHeld(next); live.setHeld(next); }
  function toggleAuto() { const next = !autoAnswer; setAutoAnswer(next); live.setAutoAnswer(next); setMenuOpen(false); }
  function toggleClickThrough() { setMenuOpen(false); void bridge.setClickThrough(!clickThrough).then(setClickThrough); }
  function end() { if (!confirmEnd) { setConfirmEnd(true); return; } setConfirmEnd(false); void live.stop(); }

  // Global shortcuts in the desktop app; in a browser preview the same keys work while the page has focus.
  const onShortcut = useEffectEvent((name: DesktopShortcut) => {
    // A shortcut asks for something on screen: a minimized window opens to show it.
    setMinimizedAt(null);
    if (group) {
      if (name === "answer") live.discuss?.("reply");
      if (name === "scroll-up" || name === "scroll-down") scrollAnswer(name === "scroll-up" ? -1 : 1);
      return;
    }
    switch (name) {
      case "glance": setGlance(on => !on); break;
      case "answer": if (screenOnly) void analyze(); else answerNow(); break;
      case "analyze": void analyze(); break;
      case "add-screen": void addScreen(); break;
      case "scroll-up": scrollAnswer(-1); break;
      case "scroll-down": scrollAnswer(1); break;
      case "previous": setSelected(current => stepEntry(entries.length, current, -1)); break;
      case "next": setSelected(current => stepEntry(entries.length, current, 1)); break;
    }
  });
  useEffect(() => bridge.onShortcut(name => onShortcut(name)), [bridge]);
  useEffect(() => {
    if (inApp || web) return;
    const key = (event: KeyboardEvent) => {
      // On the home page, the preview must not take keys (Ctrl+G is the browser's Find next) from the rest of the page.
      if (isPreview && !root.current?.contains(event.target as Node)) return;
      const name = shortcutFromKey(event); if (!name) return; event.preventDefault(); onShortcut(name);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [inApp, isPreview, web]);
  // Click-through is toggled by its shortcut in the app; the page only shows the state.
  useEffect(() => bridge.onWindowState(windowState => setClickThrough(windowState.clickThrough)), [bridge]);
  useEffect(() => { if (!confirmEnd) return; const timer = setTimeout(() => setConfirmEnd(false), END_CONFIRM_MS); return () => clearTimeout(timer); }, [confirmEnd]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(""), NOTICE_MS); return () => clearTimeout(timer); }, [notice]);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => { if (!menu.current?.contains(event.target as Node)) setMenuOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", escape); };
  }, [menuOpen]);

  function startResize(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    resize.current = { id: event.pointerId, x: event.clientX, y: event.clientY, width: overlayWidth, height: prefs.bodyHeight };
    event.currentTarget.setPointerCapture(event.pointerId);
    const target = event.currentTarget;
    const pointerScale = preview?.scale && preview.scale > 0 ? preview.scale : 1;
    const move = (moveEvent: PointerEvent) => {
      const drag = resize.current;
      if (!drag || drag.id !== moveEvent.pointerId) return;
      onOverlayWidth?.(clamp(drag.width + (moveEvent.clientX - drag.x) / pointerScale, OVERLAY_WIDTH.min, OVERLAY_WIDTH.max));
      setPrefs(current => ({ ...current, bodyHeight: clamp(drag.height + (moveEvent.clientY - drag.y) / pointerScale, BODY_HEIGHT.min, BODY_HEIGHT.max) }));
    };
    const up = () => { resize.current = null; target.removeEventListener("pointermove", move); target.removeEventListener("pointerup", up); target.removeEventListener("pointercancel", up); };
    target.addEventListener("pointermove", move); target.addEventListener("pointerup", up); target.addEventListener("pointercancel", up);
  }

  const caption = web && !sources.microphone ? "Microphone muted" : screenOnly ? (state.detail || `Open a question, then Analyze${keyFor("analyze") ? ` (${keyFor("analyze")})` : ""}. Each screenshot uses 1 minute.`)
    : latestSpeech || (state.phase === "reconnecting" ? "Reconnecting…" : listening ? "Listening…" : state.detail || "Starting your audio…");
  const error = state.error && state.error !== dismissedError ? state.error : "";
  const message = error || notice || audio.problem;
  const minimized = minimizedAt !== null;
  return <>
  {minimized && <DesktopBubble onOpen={() => setMinimizedAt(null)} onMove={bridge.canMove ? bridge.moveBy : undefined}
    listening={listening} unread={Math.max(0, entries.length - minimizedAt)} />}
  <div ref={root} className={`iwd-overlay ${clickThrough ? "is-click-through" : ""}`} style={web ? undefined : minimized ? { width: overlayWidth, display: "none" } : { width: overlayWidth }}>
    <div className="iwd-toolbar" role="toolbar" aria-label="Live session controls">
      {!web && <span className="iwd-toolbar-brand"><BrandMark size={22} /><span className="iwd-toolbar-name">InterviewWin</span></span>}
      {!screenOnly && <>
      <LiveWave readLevels={live.levels} active={listening} />
      {!web && <button type="button" className="iwd-tool-icon" aria-pressed={sources.system} disabled={!audio.systemAvailable} title={!audio.systemAvailable ? "System audio is not available" : sources.system ? group ? "Mute call audio" : "Mute system audio (the interviewer)" : "Unmute system audio"} onClick={() => toggleSource("system")}>
        {sources.system ? <Monitor size={17} /> : <MonitorOff size={17} />}<i className={`iwd-dot ${sources.system && audio.systemAvailable ? "is-live" : ""}`} />
      </button>}
      <button type="button" className="iwd-tool-icon" aria-pressed={sources.microphone} title={sources.microphone ? "Mute your microphone" : "Unmute your microphone"} onClick={() => toggleSource("microphone")}>
        {sources.microphone ? <Mic size={17} /> : <MicOff size={17} />}<i className={`iwd-dot ${sources.microphone && audio.microphoneAvailable ? "is-live" : ""}`} />
      </button>
      <span className="iwd-divider" aria-hidden="true" />
      <button type="button" className={`iwd-tool ${pendingQuestion ? "is-ready" : ""}`} aria-label={group ? "My turn" : undefined} onClick={group ? () => live.discuss?.("reply") : answerNow} title={withKey(group ? "My turn" : pendingQuestion ? `Answer: ${pendingQuestion}` : "Answer the latest question", "answer")}><Sparkles size={16} aria-hidden="true" />{group ? "My turn" : "Answer"}</button>
      </>}
      {group ? <LiveTimer user={user} /> : <>
      {!web && <><button type="button" className="iwd-tool" onClick={() => { void analyze(); }} disabled={analyzing} title={withKey("Answer the question on your screen", "analyze")}>{analyzing ? <Loader2 size={16} className="iwd-spin" aria-hidden="true" /> : <ScanSearch size={16} aria-hidden="true" />}Analyze</button>
      <button type="button" className="iwd-tool-icon" onClick={() => { void addScreen(); }} disabled={analyzing || capturing} aria-label={parts.length ? `Add screen (${parts.length} added)` : "Add screen"}
        title={withKey("Add this screen as one part, then Analyze: a long question as you scroll, or a bug's error, code and file tree", "add-screen")}>
        {capturing ? <Loader2 size={17} className="iwd-spin" /> : <ImagePlus size={17} />}{parts.length > 0 && <b className="iwd-count" aria-hidden="true">{parts.length}</b>}
      </button></>}
      {screenOnly ? <span className="iwd-timer" title="Minutes left. Each answered screenshot uses 1 minute.">{user.minute_limit === null ? "Unlimited" : `${Math.max(0, Math.floor(user.minute_limit - user.minutes_used))} min`}</span> : <>
      <button type="button" className={`iwd-tool iwd-chat-toggle ${chatOpen ? "is-on" : ""}`} aria-label="Chat" aria-expanded={chatOpen} onClick={() => setChatOpen(open => !open)}><MessageSquare size={16} aria-hidden="true" />Chat</button>
      <button type="button" className={`iwd-tool-icon iwd-tool-toggle ${transcriptOpen ? "is-on" : ""}`} aria-label="Transcript" aria-expanded={transcriptOpen} title="Transcript: answer any line you heard" onClick={() => setTranscriptOpen(open => !open)}><ScrollText size={17} /></button>
      <LiveTimer user={user} />
      </>}
      </>}
      {!isPreview && !web && <button type="button" className="iwd-tool-icon" aria-label="Minimize" title="Minimize to a small bubble. The session keeps listening; click the bubble to open it again." onClick={() => { setMenuOpen(false); setMinimizedAt(entries.length); }}><Minus size={16} /></button>}
      {!web && <span className="iwd-tool-icon iwd-drag" title="Drag to move" aria-hidden="true"><Move size={15} /></span>}
      {!(web && group) && <div className="iwd-menu-wrap" ref={menu}>
        <button type="button" className="iwd-tool-icon" aria-label="Session options" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}><MoreVertical size={16} /></button>
        {menuOpen && <div className="iwd-menu iwd-menu-dark" role="menu">
          {!screenOnly && !group && <>
          <button type="button" role="menuitemcheckbox" aria-checked={autoAnswer} onClick={toggleAuto}>Auto answer: {autoAnswer ? "On" : "Off"}</button>
          <button type="button" role="menuitem" onClick={cycleDelivery} title="Click to switch: Talking points, Natural, Steps">Format: {labelOf(DELIVERY_OPTIONS, delivery)}</button>
          <button type="button" role="menuitem" onClick={cycleLength} title="Click to switch: Short, Medium, Detailed">Length: {labelOf(LENGTH_OPTIONS, length)}</button>
          <button type="button" role="menuitem" onClick={cycleCodingHelp} title="Click to switch: Full code, Approach, Hints">Coding help: {labelOf(CODING_HELP_OPTIONS, codingHelp)}</button>
          {!web && <button type="button" role="menuitem" onClick={explainScreen} disabled={analyzing} title="Explain the code on your screen block by block, with any bug and its fix">Explain the code on screen</button>}
          {repo && <button type="button" role="menuitem" onClick={repoWalkthrough} title="A five-minute walkthrough of the opened repository">Repo walkthrough: {repo.name}</button>}
          <button type="button" role="menuitemcheckbox" aria-checked={glance} onClick={() => { setGlance(on => !on); setMenuOpen(false); }}>{withKey(`Glance: ${glance ? "On" : "Off"}`, "glance")}</button>
          </>}
          {canClickThrough && <button type="button" role="menuitemcheckbox" aria-checked={clickThrough} onClick={toggleClickThrough}>{withKey(`Click-through: ${clickThrough ? "On" : "Off"}`, "click-through")}</button>}
          {!web && (group ? <button type="button" role="menuitem" onClick={() => { live.discuss?.("reply"); setMenuOpen(false); }}>{withKey("My turn", "answer")}</button> : <button type="button" role="menuitem" onClick={() => { setHelpOpen(true); setMenuOpen(false); }}>Keyboard shortcuts</button>)}
        </div>}
      </div>}
      <button type="button" className={`iwd-end ${confirmEnd ? "is-confirm" : ""}`} onClick={end} aria-label={confirmEnd ? "Click again to end the session" : "End session"}>{confirmEnd ? "End?" : web ? "End" : <X size={16} />}</button>
    </div>
    <p className="iwd-caption" aria-live="off">{caption}</p>
    {parts.length > 0 && <div className="iwd-parts" role="status">
      <Layers size={14} aria-hidden="true" />
      {chatOpen ? <span>{parts.length} of {MAX_SCREEN_PARTS} screens attached. Type your message and send it with them{parts.length < MAX_SCREEN_PARTS ? ", or scroll and attach the next part" : ""}.</span>
        : <span>{parts.length} of {MAX_SCREEN_PARTS} screens added. {parts.length < MAX_SCREEN_PARTS ? <>Scroll and add the next part{keyFor("add-screen") ? ` (${keyFor("add-screen")})` : ""}, or </> : null}Analyze{keyFor("analyze") ? ` (${keyFor("analyze")})` : ""} to answer from {parts.length < MAX_SCREEN_PARTS ? "all of them plus this screen" : "them"}.</span>}
      <button type="button" onClick={clearParts} aria-label="Clear added screens"><X size={13} /></button>
    </div>}
    {clickThrough && <p className="iwd-passthrough" role="status"><MousePointerClick size={14} aria-hidden="true" />Click-through is on: clicks reach the app behind. Press {keyFor("click-through")} to use this window again.</p>}
    {chatOpen && <form className="iwd-chat" onSubmit={sendChat}>
      {!web && <button type="button" className="iwd-chat-attach" onClick={() => { void addScreen(); }} disabled={analyzing || capturing}
        aria-label={parts.length ? `Attach another screen (${parts.length} attached)` : "Attach your screen"} title="Attach your screen to this message. Scroll or switch windows and attach more, then type and send.">
        {capturing ? <Loader2 size={15} className="iwd-spin" /> : <ImagePlus size={15} />}{parts.length > 0 && <b aria-hidden="true">{parts.length}</b>}
      </button>}
      <input autoFocus value={chatText} maxLength={4000} placeholder={web ? "Type a question…" : parts.length ? `Ask about the ${parts.length === 1 ? "attached screen" : `${parts.length} attached screens`}…` : "Type a question, or attach your screen first…"}
        aria-label="Type a question" onChange={event => setChatText(event.target.value)} />
      <button type="submit" disabled={!chatText.trim() || analyzing} aria-label={parts.length ? "Send the message with the attached screens" : "Send question"}><Send size={15} /></button>
    </form>}
    {helpOpen && <DesktopShortcutsHelp status={shortcutStatus} platform={platform} inApp={inApp} requested={setup.shortcuts} onClose={() => setHelpOpen(false)} />}
    {transcriptOpen && <DesktopTranscript transcripts={state.transcripts} pendingQuestion={pendingQuestion} onAnswer={answerLine} />}
    {message && <div className="iwd-live-notice" role={error ? "alert" : "status"}>
      <span>{message}</span>
      {error && <button type="button" onClick={() => setDismissedError(state.error)} aria-label="Dismiss"><X size={13} /></button>}
    </div>}
    {group ? <DiscussionCard live={live} shortcut={keyFor("answer")} bodyRef={body} /> : <DesktopAnswerCard web={web} entries={entries} selected={selected} onSelect={setSelected} glance={glance} onToggleGlance={() => setGlance(on => !on)} held={held} onToggleHeld={toggleHeld}
      opacity={prefs.opacity} onOpacity={opacity => setPrefs(current => ({ ...current, opacity }))}
      textScale={prefs.textScale} onTextScale={textScale => setPrefs(current => ({ ...current, textScale: clamp(textScale, TEXT_SCALE.min, TEXT_SCALE.max) }))}
      onClear={() => { live.clearEntries(); setSelected(null); }} onRefine={refine}
      collapsed={collapsed} onCollapse={() => setCollapsed(value => !value)} bodyHeight={prefs.bodyHeight} bodyRef={body} onResizeStart={startResize}
      listening={listening} autoAnswer={autoAnswer} screenOnly={screenOnly} keys={{ glance: keyFor("glance") }} />}
  </div>
  </>;
}
