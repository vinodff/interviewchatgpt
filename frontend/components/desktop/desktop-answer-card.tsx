"use client";
import { useEffect, useMemo, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { AlertTriangle, Brain, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ChevronsDown, Copy, Eye, FileText, HelpCircle, Pause, Play, Trash2, Zap } from "lucide-react";
import { glanceOf } from "@/lib/glance";
import { PRIVATE_NOTE, isPrivateNote, latencyLabel, latencyTone, refineOptionsFor, stepEntry, visibleEntryIndex, type AnswerEntry, type RefineKind } from "@/lib/desktop-answers";
import { QUESTION_KIND_LABELS } from "@/lib/question-kind";
import { AnswerText, CodeBlock } from "./answer-text";

/** Answer text size, in percent of the default. */
export const TEXT_SCALE = { min: 80, max: 150, step: 10, initial: 100 } as const;
const COPIED_MS = 1500;

type Props = {
  entries: AnswerEntry[];
  selected: number | null;
  onSelect: (index: number | null) => void;
  glance: boolean;
  onToggleGlance: () => void;
  held: boolean;
  onToggleHeld: () => void;
  opacity: number;
  onOpacity: (value: number) => void;
  textScale: number;
  onTextScale: (value: number) => void;
  onClear: () => void;
  onRefine: (kind: RefineKind, entry: AnswerEntry) => void;
  collapsed: boolean;
  onCollapse: () => void;
  bodyHeight: number;
  /** The scrolling answer body, so keyboard shortcuts can scroll it. */
  bodyRef: RefObject<HTMLDivElement | null>;
  onResizeStart: (event: ReactPointerEvent<HTMLElement>) => void;
  listening: boolean;
  autoAnswer: boolean;
  /** An MCQ test: nothing is heard, every answer comes from a screenshot. */
  screenOnly?: boolean;
  web?: boolean;
  /** Tooltip hints, e.g. "Ctrl+G". Empty when the shortcut is off. */
  keys: { glance: string };
};

function GlanceView({ answer }: { answer: string }) {
  const glance = useMemo(() => glanceOf(answer), [answer]);
  // Nothing to condense (short or unsplittable): the full answer IS the glance, never an empty card.
  if (!glance) return <AnswerText answer={answer} />;
  if (glance.kind === "code") return <>{glance.note && <p className="iwd-glance-note">{glance.note}</p>}<CodeBlock code={glance.code} language={glance.language} /></>;
  return <ul className="iwd-glance-points">{glance.points.map((point, index) => <li key={index}>{point}</li>)}</ul>;
}

/** Whole seconds since a moment, updated every second while running. */
function useSecondsSince(since: number | undefined, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return since ? Math.max(0, Math.round((now - since) / 1000)) : 0;
}

/** Think mode on the mode row: a clock while the model reasons, then how long it took. */
function ThinkChip({ entry }: { entry: AnswerEntry }) {
  const seconds = useSecondsSince(entry.thinkingSince, !entry.done);
  const label = entry.done ? entry.latencyMs !== undefined ? `Thought for ${latencyLabel(entry.latencyMs)}` : "Thought it through" : `Thinking · ${seconds}s`;
  return <span className={`iwd-think ${entry.done ? "" : "is-live"}`} title="Think mode: this screen needed careful reasoning, so the answer takes longer">
    <Brain size={12} aria-hidden="true" />{label}
  </span>;
}

/** What a screenshot of a bug is waiting on in Think mode, before the first words arrive. */
function ThinkingNote({ debug }: { debug: boolean }) {
  return <div className="iwd-thinking-note">
    <p><strong>Thinking it through.</strong> {debug ? "Reading the error, the stack trace and your code to find the exact file, line and fix." : "Working through the problem and its edge cases before answering."}</p>
    <p className="iwd-dim">This takes longer than a quick answer, usually under a minute.</p>
  </div>;
}

/**
 * A fix that removes lines no screenshot or file showed: the model guessed them, so the user checks the
 * file before changing it.
 */
function UnverifiedNote({ lines }: { lines: readonly string[] }) {
  return <div className="iwd-unverified" role="note">
    <AlertTriangle size={14} aria-hidden="true" />
    <div>
      <p><strong>Check before you change these lines.</strong> They were not in any screenshot or file the AI saw, so they may not match your code:</p>
      <ul>{lines.map(line => <li key={line}><code>{line}</code></li>)}</ul>
      <p className="iwd-dim">Attach a screenshot of that part of the file in Chat for an exact fix.</p>
    </div>
  </div>;
}

/** Copy, and the one-tap follow-ups, under a finished answer. */
function AnswerActions({ entry, onRefine }: { entry: AnswerEntry; onRefine: (kind: RefineKind, entry: AnswerEntry) => void }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try { await navigator.clipboard.writeText(entry.answer); setCopied(true); } catch { setCopied(false); }
  }
  return <div className="iwd-answer-actions" role="group" aria-label="Answer actions">
    {entry.done && refineOptionsFor(entry).map(option => <button key={option.kind} type="button" className="iwd-chip" onClick={() => onRefine(option.kind, entry)}>{option.label}</button>)}
    <span className="iwd-spacer" />
    <button type="button" className="iwd-chip" onClick={() => { void copy(); }} aria-label="Copy answer">{copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}{copied ? "Copied" : "Copy"}</button>
  </div>;
}

export function DesktopAnswerCard(props: Props) {
  const { entries, selected, onSelect, glance, onToggleGlance, held, onToggleHeld, opacity, onOpacity, textScale, onTextScale, onClear, onRefine, collapsed, onCollapse, bodyHeight, bodyRef, onResizeStart, listening, autoAnswer, screenOnly = false, keys } = props;
  const index = visibleEntryIndex(entries.length, selected);
  const entry = index >= 0 ? entries[index] : null;
  const following = selected === null;
  // A new answer starts at its first line.
  useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [entry?.id, bodyRef]);
  const clarification = entry && isPrivateNote(entry.answer);
  const pendingMarker = entry && !entry.done && PRIVATE_NOTE.startsWith(entry.answer.trimStart());
  const condensable = entry ? glanceOf(entry.answer) !== null : false;
  const style = { "--iwd-card-alpha": String(opacity / 100), "--iwd-text-scale": String(textScale / 100) } as CSSProperties;
  const glanceHint = keys.glance ? ` · ${keys.glance}` : "";

  return <section className={`iwd-answer ${collapsed ? "is-collapsed" : ""}`} style={style} aria-label="Suggested answers">
    <div className="iwd-answer-bar">
      <button type="button" className="iwd-dark-btn" aria-label="Previous answer" disabled={index <= 0} onClick={() => onSelect(stepEntry(entries.length, selected, -1))}><ChevronLeft size={15} /></button>
      <span className="iwd-pager" aria-live="polite">{entries.length ? `${index + 1} / ${entries.length}` : "0 / 0"}</span>
      <button type="button" className="iwd-dark-btn" aria-label="Next answer" disabled={index < 0 || index >= entries.length - 1} onClick={() => onSelect(stepEntry(entries.length, selected, 1))}><ChevronRight size={15} /></button>
      <button type="button" className={`iwd-dark-btn ${following ? "is-on" : ""}`} aria-label="Jump to the latest answer" aria-pressed={following} title="Follow the latest answer" onClick={() => onSelect(null)}><ChevronsDown size={15} /></button>
      <button type="button" className={`iwd-dark-btn ${held ? "is-warn" : ""}`} aria-label={held ? "Resume new answers" : "Hold this answer"} aria-pressed={held} title={held ? "Resume: show answers to new questions" : "Hold: keep this answer on screen while you read"} onClick={onToggleHeld}>{held ? <Play size={14} /> : <Pause size={14} />}</button>
      <span className="iwd-spacer" />
      <span className="iwd-text-size" role="group" aria-label="Answer text size">
        <button type="button" className="iwd-dark-btn is-small-a" aria-label="Smaller text" title={`Smaller text (${textScale}%)`} disabled={textScale <= TEXT_SCALE.min} onClick={() => onTextScale(textScale - TEXT_SCALE.step)}>A</button>
        <button type="button" className="iwd-dark-btn is-large-a" aria-label="Larger text" title={`Larger text (${textScale}%)`} disabled={textScale >= TEXT_SCALE.max} onClick={() => onTextScale(textScale + TEXT_SCALE.step)}>A</button>
      </span>
      {!props.web && <label className="iwd-opacity"><span>OPACITY</span><input type="range" min={35} max={100} step={5} value={opacity} onChange={event => onOpacity(Number(event.target.value))} aria-label="Answer card opacity" /><output>{opacity}%</output></label>}
      <button type="button" className="iwd-dark-btn" aria-label="Clear answers" title="Clear answers" disabled={!entries.length} onClick={onClear}><Trash2 size={14} /></button>
      <button type="button" className="iwd-dark-btn" aria-label={collapsed ? "Show answers" : "Hide answers"} aria-expanded={!collapsed} onClick={onCollapse}>{collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}</button>
    </div>
    {!collapsed && <>
      {entry ? <>
        <h2 className="iwd-question"><HelpCircle size={18} aria-hidden="true" /><span>{entry.question}</span></h2>
        <div className="iwd-mode-row">
          {clarification ? <span className="iwd-mode-chip is-glance">FOR YOU ONLY</span> : <span className={`iwd-mode-chip ${glance ? "is-glance" : ""}`}><Eye size={13} aria-hidden="true" />{glance ? condensable ? "GLANCE" : "GLANCE · SHORT ANSWER" : "FULL ANSWER"}</span>}
          {entry.screenKind === "debug" ? <span className="iwd-kind is-debug">Debug</span>
            : entry.kind && QUESTION_KIND_LABELS[entry.kind] && <span className={`iwd-kind is-${entry.kind}`}>{QUESTION_KIND_LABELS[entry.kind]}</span>}
          {entry.thinking ? <ThinkChip key={entry.id} entry={entry} />
            : entry.latencyMs !== undefined && <span className={`iwd-latency is-${latencyTone(entry.latencyMs)}`} title="Time from the question to the first words on screen"><Zap size={11} aria-hidden="true" />{latencyLabel(entry.latencyMs)}</span>}
          {!entry.done && !(entry.thinking && !entry.answer) && <span className="iwd-composing"><i aria-hidden="true" />Composing…</span>}
          {!clarification && <button type="button" className="iwd-mode-toggle" onClick={onToggleGlance}>{glance ? "Full answer" : "Glance"}{glanceHint}</button>}
        </div>
        <div ref={bodyRef} className="iwd-answer-body" style={{ height: bodyHeight }} tabIndex={0} aria-live={following ? "polite" : "off"}>
          {clarification ? <aside className="iwd-next-capture" aria-label="Candidate clarification">
            <strong>Missing personal detail</strong>
            <p>{entry.answer.trimStart().slice(PRIVATE_NOTE.length).trim()}</p>
            <span>For you to check before answering.</span>
          </aside> : entry.answer && !pendingMarker ? glance ? <GlanceView answer={entry.answer} /> : <AnswerText answer={entry.answer} />
            : entry.thinking ? <ThinkingNote debug={entry.screenKind === "debug"} /> : <p className="iwd-dim">Working on it…</p>}
          {entry.done && !glance && entry.unverified?.length ? <UnverifiedNote lines={entry.unverified} /> : null}
          {entry.done && !glance && entry.screenKind === "debug" && /\*\*Need to see:\*\*/.test(entry.answer) &&
            <p className="iwd-next-capture">Capture what it asks with Add screen, or attach it in Chat with a note, then send. The AI keeps the code you have shown in this session.</p>}
        </div>
        {entry.sources && entry.sources.length > 0 && <div className="iwd-sources" aria-label="Sources this answer used">
          <span>SOURCES</span>{entry.sources.map(source => <span key={source} className="iwd-source" title={source}><FileText size={11} aria-hidden="true" />{source}</span>)}
        </div>}
        {entry.answer && !clarification && !pendingMarker && <AnswerActions key={entry.id} entry={entry} onRefine={onRefine} />}
      </> : <div className="iwd-answer-empty" style={{ height: bodyHeight + 64 }}>
        <span className={`iwd-pulse ${listening ? "is-live" : ""}`} aria-hidden="true" />
        {screenOnly ? <>
          <h2>Ready for your first question</h2>
          <p>Open a question on screen, then press Analyze. For a long question, add each part as you scroll, then Analyze.</p>
        </> : <>
        <h2>{listening ? "Listening for the next question" : "Getting ready…"}</h2>
        <p>{autoAnswer ? "Answers appear here as soon as a question is asked." : "Questions you hear wait for you. Press Answer when you want a suggestion."} {props.web ? "You can also type a question in Chat." : "Use Analyze for a question on your screen, or Chat to type one."}</p>
        </>}
      </div>}
      {!props.web && <span className="iwd-resize" role="separator" aria-label="Resize answer card" onPointerDown={onResizeStart} />}
    </>}
  </section>;
}
