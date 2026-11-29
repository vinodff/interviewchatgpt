"use client";
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { AudioLines, BookOpen, ChevronDown, Clock3, Headphones, Menu, Mic, MonitorUp, Radio, Square, Waves } from "lucide-react";
import { AnswerReader } from "@/components/answer-reader";
import { ANSWER_HEIGHT_DEFAULT, ANSWER_HEIGHT_MAX, ANSWER_HEIGHT_MIN, answerHeightFor, answerHeightFromDrag, answerHeightFromKey, displayedAnswerHeight } from "@/lib/mobile-live-layout";
import type { Preferences } from "@/lib/types";
import type { MobileDemoState } from "./use-mobile-demo";

/**
 * The web app's mobile live screen (components/live-panel.tsx at phone width), drawn for the home
 * page's phone preview: answer on top, the resize handle, the dark control dock, then the question
 * in focus and the transcript. The real styles only apply on a real phone-width page, so
 * mobile-demo.css restates them for this screen. The answer itself is the app's AnswerReader.
 */
/** The app's viewport inside the phone, in device CSS px (the preview scales it to fit). */
export const APP_VIEWPORT = { width: 360, height: 744 } as const;
const STATUS = { idle: "Ready when you are", connecting: "Connecting", listening: "Listening live", ended: "Session stopped" } as const;

type Props = {
  demo: MobileDemoState;
  locked: boolean;
  onLock: (locked: boolean) => void;
  onStart: () => void;
  onEnd: () => void;
  /** The answer text size setting, in px (14–24, as in Answer options). */
  textSize: number;
};

function clockOf(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function MobileLiveScreen({ demo, locked, onLock, onStart, onEnd, textSize }: Props) {
  const answerPane = useRef<HTMLElement>(null);
  const layout = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ id: number; startY: number; startHeight: number } | null>(null);
  const [answerHeight, setAnswerHeight] = useState(ANSWER_HEIGHT_DEFAULT);
  // The answer a resize happened on keeps the visitor's size, not the code auto-expand (as in the app).
  const [codeExpandDismissed, setCodeExpandDismissed] = useState<string | null>(null);
  const active = demo.phase === "connecting" || demo.phase === "listening";
  const codeOpen = demo.answer.includes("```") && codeExpandDismissed !== demo.generation;
  const visibleHeight = displayedAnswerHeight(answerHeightFor(answerHeight, codeOpen), APP_VIEWPORT.height);
  const resize = (height: number) => { setCodeExpandDismissed(demo.generation); setAnswerHeight(height); };
  const status = active ? `${clockOf(demo.seconds)} · ${STATUS[demo.phase]}` : STATUS[demo.phase];
  const reader: Preferences = { reading_mode: "auto", reading_wpm: 130, answer_text_size: textSize };

  function onHandleDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    dragging.current = { id: event.pointerId, startY: event.clientY, startHeight: visibleHeight };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onHandleMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragging.current;
    const box = layout.current?.getBoundingClientRect();
    if (drag?.id === event.pointerId && box) resize(answerHeightFromDrag(drag.startHeight, drag.startY, event.clientY, box.height));
  }
  function onHandleKey(event: KeyboardEvent<HTMLDivElement>) {
    const next = answerHeightFromKey(visibleHeight, event.key);
    if (next === null) return;
    event.preventDefault();
    resize(next);
  }

  return <div ref={layout} className={`mw-app ${active ? "is-live" : "is-idle"}`} style={{ "--answer-height": `${visibleHeight}%` } as CSSProperties}>
    <section ref={answerPane} className="mw-answer" aria-label="Suggested answer" tabIndex={0}>
      {demo.answer ? <>
        <div className="mw-answer-top">
          <button type="button" className={`mw-keep ${locked ? "is-locked" : ""}`} aria-pressed={locked} onClick={() => onLock(!locked)}
            title={locked ? "Click to unlock and allow new questions" : "Click to lock this answer on screen while reading"}>
            {locked ? "🔒 Locked (Reading)" : "🔓 Keep answer"}
          </button>
        </div>
        <AnswerReader key={demo.generation || "stopped"} answer={demo.answer} generation={demo.generation} active={demo.phase === "listening"} visible
          completion={demo.completion} speech={demo.speech} preferences={reader} containerRef={answerPane} />
      </> : <div className="mw-answer-empty">
        <p>{demo.answering ? "A response will appear here as it is generated." : "Your suggested answer will appear here when a spoken question is detected."}</p>
      </div>}
    </section>

    <section className="mw-lower" aria-label="Live controls and context">
      <div className="mw-resize" role="separator" aria-label="Resize answer area" aria-orientation="horizontal" tabIndex={0}
        aria-valuemin={ANSWER_HEIGHT_MIN} aria-valuemax={ANSWER_HEIGHT_MAX} aria-valuenow={visibleHeight} aria-valuetext={`${visibleHeight} percent of the screen for the answer`}
        onKeyDown={onHandleKey} onPointerDown={onHandleDown} onPointerMove={onHandleMove}
        onPointerUp={() => { dragging.current = null; }} onPointerCancel={() => { dragging.current = null; }}>
        <span className="mw-grip" aria-hidden="true" /><span>Answer area · {visibleHeight}%</span>
      </div>
      <div className="mw-dock" role="group" aria-label="Interview controls">
        <span className="mw-brand" aria-hidden="true"><AudioLines size={26} /></span>
        <div className="mw-title">
          <p>Live interview</p>
          {/* Not a live region here: the clock ticks every second and the preview plays on its own. */}
          <div className="mw-state"><span className={demo.phase === "listening" ? "mw-dot is-live" : "mw-dot"} /><span>{status}</span></div>
        </div>
        {active
          ? <button type="button" className="mw-stop" aria-label="End interview" onClick={onEnd}><Square size={13} fill="currentColor" aria-hidden="true" />End</button>
          : <button type="button" className="mw-start" aria-label="Start interview" onClick={onStart}><Radio size={16} aria-hidden="true" />Start</button>}
        <span className="mw-menu" aria-hidden="true"><Menu size={22} /></span>
      </div>

      <div className="mw-scroll">
        <section className="mw-question" aria-label="The question in focus">
          <div className="mw-question-top">
            <div><span className="mw-spark"><Waves size={19} aria-hidden="true" /></span><span>THE QUESTION IN FOCUS</span></div>
            {demo.latency !== null && <span className="mw-latency"><Clock3 size={13} aria-hidden="true" /> {demo.latency < 1000 ? `${demo.latency}ms (Instant)` : `${(demo.latency / 1000).toFixed(1)}s`}</span>}
          </div>
          <div className="mw-question-block">
            <p className="mw-question-text">{demo.question || (active ? "Listening for the next question…" : "Great answers start with listening.")}</p>
            {!demo.question && <p className="mw-question-help">{active ? "Questions are detected automatically as the conversation unfolds. You can also ask or tap a question below." : "Start an authorized live session. We’ll recognize spoken questions and connect them to your knowledge."}</p>}
            {demo.keywords.length > 0 && <div className="mw-keywords">{demo.keywords.map(word => <span key={word}>{word}</span>)}</div>}
          </div>
        </section>

        <details className="mw-panel" open>
          <summary><Mic size={18} aria-hidden="true" /><span>Conversation transcript</span><ChevronDown size={17} aria-hidden="true" /></summary>
          <div className="mw-log" role="log" aria-label="Live conversation transcript" aria-live="off">
            {demo.transcripts.length ? demo.transcripts.map(turn => <div key={turn.id} className={`mw-turn ${turn.final ? "" : "is-partial"}`}>
              <span>{turn.role === "interviewer" ? "Interviewer" : "You"}</span>
              <p>{turn.text}{!turn.final && <span className="mw-caret" aria-hidden="true" />}</p>
            </div>) : <div className="mw-log-empty"><Mic size={21} aria-hidden="true" /><p>{active ? "Recognized speech will appear here." : "Your conversation transcript will appear once audio starts."}</p></div>}
          </div>
          {demo.firstTokenMs !== null && <div className="mw-metrics">
            <span>{demo.questions} questions</span><span>0 reconnects</span><span>0 audio blocks dropped</span><span>First token: {demo.firstTokenMs}ms</span>
          </div>}
        </details>
        <details className="mw-panel">
          <summary><Headphones size={18} aria-hidden="true" /><span>Interview audio</span><ChevronDown size={17} aria-hidden="true" /></summary>
          <p className="mw-row"><MonitorUp size={17} aria-hidden="true" /><span>Microphone · mixed speakers</span><small>CH 0</small></p>
          <p className="mw-note">Session text will be retained. Audio is never stored.</p>
        </details>
        <details className="mw-panel">
          <summary><BookOpen size={18} aria-hidden="true" /><span>Answer evidence</span><ChevronDown size={17} aria-hidden="true" /></summary>
          <p className="mw-note">Supporting excerpts appear here with your answer.</p>
        </details>
        <details className="mw-panel">
          <summary><BookOpen size={18} aria-hidden="true" /><span>Connected context · 2</span><ChevronDown size={17} aria-hidden="true" /></summary>
          <p className="mw-note">resume.pdf · projects.md</p>
        </details>
      </div>
    </section>
  </div>;
}
