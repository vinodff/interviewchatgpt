"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppWindow, CircleCheck, CircleX, Clock, Eye, Maximize, MousePointerClick, ShieldCheck, TriangleAlert, type LucideIcon } from "lucide-react";
import { onNativeProctorSignal } from "@/lib/desktop-proctor-bridge";
import {
  MAX_VIOLATIONS,
  PRACTICE_QUESTIONS,
  TEST_DURATION_MS,
  applySignal,
  describeViolation,
  formatClock,
  formatDuration,
  isPresent,
  proctorReport,
  scoreAnswers,
  signalLabel,
  startProctor,
  type ProctorSignal,
  type ProctorState,
} from "@/lib/practice-test";

type Phase = "intro" | "exam" | "result";
type EndReason = "submitted" | "time" | "violations";

const subscribeNever = () => () => {};
const readFullscreenEnabled = () => document.fullscreenEnabled === true;
const assumeFullscreenEnabled = () => true;
const inFullscreen = () => Boolean(document.fullscreenElement);
const emptyAnswers = (): (number | null)[] => PRACTICE_QUESTIONS.map(() => null);

const END_TITLE: Record<EndReason, string> = {
  submitted: "Test submitted",
  time: "Time is up. Your test was submitted",
  violations: `Test ended after ${MAX_VIOLATIONS} warnings`,
};

/**
 * A proctored practice test. While it runs it listens to window blur/focus, the Page Visibility API and the
 * Fullscreen API, warns on every absence, blocks the questions until fullscreen is back, and submits the test at
 * MAX_VIOLATIONS. Everything stays in this page: nothing is sent anywhere.
 */
export function PracticeTest() {
  const fullscreenSupported = useSyncExternalStore(subscribeNever, readFullscreenEnabled, assumeFullscreenEnabled);
  const [phase, setPhase] = useState<Phase>("intro");
  const [startError, setStartError] = useState("");
  const [returnError, setReturnError] = useState("");
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [endReason, setEndReason] = useState<EndReason>("submitted");
  const [answers, setAnswers] = useState<(number | null)[]>(emptyAnswers);
  const [current, setCurrent] = useState(0);
  const [proctor, setProctor] = useState<ProctorState | null>(null);
  const [seenWarnings, setSeenWarnings] = useState(0);
  const [confirmingSubmit, setConfirmingSubmit] = useState(false);
  const proctorRef = useRef<ProctorState | null>(null);
  const startedAtRef = useRef(0);
  const endedRef = useRef(true);

  const finish = useCallback((reason: EndReason) => {
    if (endedRef.current) return;
    endedRef.current = true;
    setEndReason(reason);
    setNow(Date.now());
    setConfirmingSubmit(false);
    setPhase("result");
    if (inFullscreen()) document.exitFullscreen().catch(() => undefined);
  }, []);

  const record = useCallback((signal: ProctorSignal) => {
    const state = proctorRef.current;
    if (!state || endedRef.current) return;
    const next = applySignal(state, signal, Date.now() - startedAtRef.current);
    if (next === state) return;
    proctorRef.current = next;
    setProctor(next);
    if (next.violations.length >= MAX_VIOLATIONS) finish("violations");
  }, [finish]);

  useEffect(() => {
    if (phase !== "exam") return;
    // 1. Window blur: the exam window lost focus. 2. Window focus: it is active again.
    const onBlur = () => record("blur");
    const onFocus = () => record("focus");
    // 3. Page Visibility API: the tab was hidden (tab switch, minimize) or shown again.
    const onVisibility = () => record(document.visibilityState === "hidden" ? "hidden" : "visible");
    // 4. Fullscreen API: the page left or re-entered fullscreen.
    const onFullscreen = () => record(inFullscreen() ? "fullscreen-enter" : "fullscreen-exit");
    // A reload or closed tab would lose the attempt, so the browser asks first.
    const onBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("fullscreenchange", onFullscreen);
    window.addEventListener("beforeunload", onBeforeUnload);
    // In InterviewWin's desktop practice-test window (DevTools disabled there), the same window-manager
    // signal arrives a second time over a channel this page's own script can't spoof; applySignal
    // ignores a signal that changes nothing, so this never double-counts one absence.
    const unsubscribeNative = onNativeProctorSignal(record);
    const timer = window.setInterval(() => {
      const at = Date.now();
      setNow(at);
      if (at - startedAtRef.current >= TEST_DURATION_MS) finish("time");
    }, 250);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("fullscreenchange", onFullscreen);
      window.removeEventListener("beforeunload", onBeforeUnload);
      unsubscribeNative();
      window.clearInterval(timer);
    };
  }, [phase, record, finish]);

  async function start() {
    setStartError("");
    if (fullscreenSupported && !inFullscreen()) {
      try {
        await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      } catch {
        setStartError("The browser blocked fullscreen. The test runs in fullscreen, so allow it and press Start again.");
        return;
      }
    }
    const at = Date.now();
    const state = startProctor({
      focused: document.hasFocus(),
      visible: document.visibilityState === "visible",
      fullscreen: inFullscreen(),
      requireFullscreen: fullscreenSupported,
    });
    startedAtRef.current = at;
    proctorRef.current = state;
    endedRef.current = false;
    setProctor(state);
    setStartedAt(at);
    setNow(at);
    setAnswers(emptyAnswers());
    setCurrent(0);
    setSeenWarnings(0);
    setReturnError("");
    setConfirmingSubmit(false);
    setPhase("exam");
  }

  async function returnToFullscreen() {
    setReturnError("");
    try {
      await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      setSeenWarnings(proctorRef.current?.violations.length ?? 0);
    } catch {
      setReturnError("The browser blocked fullscreen. Press the button again.");
    }
  }

  function restart() {
    proctorRef.current = null;
    setProctor(null);
    setPhase("intro");
  }

  if (phase === "intro" || !proctor) return <Intro fullscreenSupported={fullscreenSupported} error={startError} onStart={start} />;
  if (phase === "result") {
    return <Result proctor={proctor} answers={answers} durationMs={now - startedAt} endReason={endReason} onRestart={restart} />;
  }

  const question = PRACTICE_QUESTIONS[current];
  const remaining = TEST_DURATION_MS - (now - startedAt);
  const violations = proctor.violations;
  const latest = violations.at(-1);
  const needsFullscreen = proctor.requireFullscreen && !proctor.fullscreen;
  const showWarning = needsFullscreen || (violations.length > seenWarnings && isPresent(proctor));
  const answered = answers.filter(answer => answer !== null).length;
  const isLast = current === PRACTICE_QUESTIONS.length - 1;
  const choose = (option: number) => setAnswers(list => list.map((value, index) => (index === current ? option : value)));

  return (
    <main className="pt-page pt-exam">
      <header className="pt-bar">
        <span className="pt-bar-title"><ShieldCheck size={18} aria-hidden /> Practice test</span>
        <div className="pt-monitor" aria-label="Proctoring status">
          <MonitorChip icon={MousePointerClick} label="Window" value={proctor.focused ? "Focused" : "Lost focus"} state={proctor.focused ? "ok" : "bad"} />
          <MonitorChip icon={Eye} label="Tab" value={proctor.visible ? "Visible" : "Hidden"} state={proctor.visible ? "ok" : "bad"} />
          <MonitorChip
            icon={Maximize}
            label="Fullscreen"
            value={!proctor.requireFullscreen ? "Not supported" : proctor.fullscreen ? "On" : "Off"}
            state={!proctor.requireFullscreen ? "off" : proctor.fullscreen ? "ok" : "bad"}
          />
          <MonitorChip icon={TriangleAlert} label="Warnings" value={`${violations.length} / ${MAX_VIOLATIONS}`} state={violations.length ? "bad" : "ok"} />
        </div>
        <span className="pt-timer" data-low={remaining < 60_000} aria-label="Time left"><Clock size={16} aria-hidden /> {formatClock(remaining, "up")}</span>
        <button type="button" className="button button-primary" onClick={() => setConfirmingSubmit(true)}>Submit</button>
      </header>

      {/* Out of fullscreen the questions are hidden, not just dimmed; behind other dialogs they are blurred. */}
      <div className="pt-body" inert={showWarning || confirmingSubmit} data-covered={needsFullscreen ? "hidden" : showWarning || confirmingSubmit ? "blur" : undefined}>
        <section className="pt-question" aria-labelledby="pt-prompt">
          <p className="pt-q-meta">Question {current + 1} of {PRACTICE_QUESTIONS.length} · {question.topic}</p>
          <h1 id="pt-prompt" className="pt-q-prompt">{question.prompt}</h1>
          <fieldset className="pt-options">
            <legend className="sr-only">Choose one answer</legend>
            {question.options.map((option, index) => (
              <label key={option} className="pt-option">
                <input type="radio" name={`q-${question.id}`} checked={answers[current] === index} onChange={() => choose(index)} />
                <span>{option}</span>
              </label>
            ))}
          </fieldset>
          <div className="pt-nav">
            <button type="button" className="button button-secondary" disabled={current === 0} onClick={() => setCurrent(current - 1)}>Previous</button>
            <button type="button" className="button button-ghost" disabled={answers[current] === null} onClick={() => setAnswers(list => list.map((value, index) => (index === current ? null : value)))}>Clear answer</button>
            {isLast
              ? <button type="button" className="button button-primary" onClick={() => setConfirmingSubmit(true)}>Submit test</button>
              : <button type="button" className="button button-primary" onClick={() => setCurrent(current + 1)}>Next</button>}
          </div>
        </section>

        <aside className="pt-side">
          <div className="pt-panel">
            <h2>Questions · {answered} of {PRACTICE_QUESTIONS.length} answered</h2>
            <div className="pt-palette">
              {PRACTICE_QUESTIONS.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`Question ${index + 1}${answers[index] !== null ? ", answered" : ""}`}
                  aria-current={index === current}
                  data-answered={answers[index] !== null}
                  onClick={() => setCurrent(index)}
                >{index + 1}</button>
              ))}
            </div>
          </div>
          <div className="pt-panel">
            <h2>Activity</h2>
            {proctor.log.length === 0
              ? <p className="pt-empty">No activity yet. Every time the window, tab or fullscreen changes, it shows here.</p>
              : (
                <ol className="pt-log">
                  {proctor.log.map((entry, index) => ({ entry, index })).slice(-8).reverse().map(({ entry, index }) => (
                    <li key={index}>
                      <time>{formatClock(entry.at)}</time>
                      <span>{signalLabel(entry.signal)}{entry.started !== null && <span className="pt-tag">Warning {entry.started}</span>}</span>
                    </li>
                  ))}
                </ol>
              )}
          </div>
        </aside>
      </div>

      {showWarning && (
        <Dialog
          title={needsFullscreen ? "Return to fullscreen to continue" : `Warning ${violations.length} of ${MAX_VIOLATIONS}`}
          action={needsFullscreen
            ? <button type="button" className="button button-primary" autoFocus onClick={returnToFullscreen}><Maximize size={16} aria-hidden /> Return to fullscreen</button>
            : <button type="button" className="button button-primary" autoFocus onClick={() => setSeenWarnings(violations.length)}>Continue the test</button>}
        >
          {latest && <p><strong>{describeViolation(latest.kinds)}</strong>{latest.returnedAt !== null && ` for ${formatDuration(latest.returnedAt - latest.at)}`}.</p>}
          <p>
            {needsFullscreen ? `This counts as warning ${violations.length} of ${MAX_VIOLATIONS}. The questions stay hidden and the timer keeps running until you return. ` : ""}
            {MAX_VIOLATIONS - violations.length === 1
              ? "One more and the test is submitted automatically."
              : `At ${MAX_VIOLATIONS} warnings the test is submitted automatically.`}
          </p>
          {returnError && <p className="pt-dialog-error" role="alert">{returnError}</p>}
        </Dialog>
      )}

      {confirmingSubmit && !showWarning && (
        <Dialog
          title="Submit the test?"
          tone="neutral"
          action={<>
            <button type="button" className="button button-secondary" onClick={() => setConfirmingSubmit(false)}>Keep going</button>
            <button type="button" className="button button-primary" autoFocus onClick={() => finish("submitted")}>Submit</button>
          </>}
        >
          <p>You answered {answered} of {PRACTICE_QUESTIONS.length} questions, with {formatClock(remaining, "up")} left.</p>
        </Dialog>
      )}
    </main>
  );
}

function Intro({ fullscreenSupported, error, onStart }: { fullscreenSupported: boolean; error: string; onStart: () => void }) {
  return (
    <main className="pt-page">
      <div className="pt-intro">
        <p className="eyebrow"><ShieldCheck size={14} aria-hidden /> PRACTICE TEST · PROCTORED MODE</p>
        <h1>Rehearse an online test under real exam rules</h1>
        <p className="pt-lead">
          {PRACTICE_QUESTIONS.length} questions on DSA, DBMS, operating systems, networking, programming and aptitude. The page watches
          the same signals that online proctoring tools use and warns you every time you leave the test.
        </p>
        <ul className="pt-facts">
          <li><Clock size={15} aria-hidden /> {TEST_DURATION_MS / 60_000} minutes</li>
          <li><CircleCheck size={15} aria-hidden /> {PRACTICE_QUESTIONS.length} questions</li>
          <li><TriangleAlert size={15} aria-hidden /> Warning {MAX_VIOLATIONS} submits the test</li>
        </ul>

        <h2>What the test watches</h2>
        <div className="pt-checks">
          <Check icon={MousePointerClick} title="Window loses focus" api="window blur event">Clicking another app or window, Alt+Tab, or opening developer tools.</Check>
          <Check icon={AppWindow} title="Window is active again" api="window focus event">Marks when you came back, so the report shows how long you were away.</Check>
          <Check icon={Eye} title="Tab is hidden" api="Page Visibility API">Switching to another tab or minimizing the browser.</Check>
          <Check icon={Maximize} title="Fullscreen status" api="Fullscreen API">The test runs in fullscreen. Leaving it (Esc) hides the questions until you return.</Check>
        </div>
        <p className="pt-note">
          Each time you leave counts as one warning, even when several signals fire together: a tab switch both blurs the window and
          hides the tab. Your answers and the report stay in this page and are not sent anywhere.
        </p>

        {!fullscreenSupported && (
          <p className="alert alert-info">This browser cannot show a page in fullscreen (common on iPhone). The test still watches focus and tab switches.</p>
        )}
        {error && <p className="alert alert-error" role="alert">{error}</p>}
        <button type="button" className="button button-primary pt-start" onClick={onStart}>
          {fullscreenSupported ? <><Maximize size={16} aria-hidden /> Start the test in fullscreen</> : "Start the test"}
        </button>
      </div>
    </main>
  );
}

function Result({ proctor, answers, durationMs, endReason, onRestart }: {
  proctor: ProctorState;
  answers: (number | null)[];
  durationMs: number;
  endReason: EndReason;
  onRestart: () => void;
}) {
  const score = scoreAnswers(PRACTICE_QUESTIONS, answers);
  const report = proctorReport(proctor, durationMs);
  const percent = Math.round((score.correct / score.total) * 100);
  return (
    <main className="pt-page">
      <div className="pt-result">
        <p className="eyebrow"><ShieldCheck size={14} aria-hidden /> PRACTICE TEST RESULT</p>
        <h1>{END_TITLE[endReason]}</h1>
        <div className="pt-score">
          <strong>{score.correct}/{score.total}</strong>
          <span>{percent}% · {score.attempted} answered · {formatClock(Math.min(durationMs, TEST_DURATION_MS))} taken</span>
        </div>

        <section className="pt-section" aria-labelledby="pt-report">
          <h2 id="pt-report">Proctoring report</h2>
          <div className="pt-stats">
            <Stat value={`${report.violations}/${MAX_VIOLATIONS}`} label="Warnings" />
            <Stat value={report.tabSwitches} label="Tab switches or minimize" />
            <Stat value={report.windowLeaves} label="Left the window" />
            <Stat value={report.fullscreenExits} label="Fullscreen exits" />
            <Stat value={formatDuration(report.awayMs)} label="Time away" />
          </div>
          {proctor.violations.length === 0
            ? <p className="alert alert-success">No warnings. You stayed on the test the whole time.</p>
            : (
              <ol className="pt-violations">
                {proctor.violations.map((violation, index) => (
                  <li key={violation.at}>
                    <span className="pt-tag">Warning {index + 1}</span>
                    <time>{formatClock(violation.at)}</time>
                    <span>{describeViolation(violation.kinds)}</span>
                    <span className="pt-away">
                      {violation.returnedAt === null ? "did not return before the test ended" : `away ${formatDuration(violation.returnedAt - violation.at)}`}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          {proctor.log.length > 0 && (
            <details className="pt-details">
              <summary>Every signal ({proctor.log.length})</summary>
              <ol className="pt-log">
                {proctor.log.map((entry, index) => (
                  <li key={index}><time>{formatClock(entry.at)}</time><span>{signalLabel(entry.signal)}</span></li>
                ))}
              </ol>
            </details>
          )}
        </section>

        <section className="pt-section" aria-labelledby="pt-review">
          <h2 id="pt-review">Review your answers</h2>
          <ol className="pt-review">
            {PRACTICE_QUESTIONS.map((question, index) => {
              const chosen = answers[index];
              const right = chosen === question.answer;
              return (
                <li key={question.id}>
                  <div className="pt-review-head">
                    {right
                      ? <CircleCheck className="pt-right" size={18} aria-label="Correct" />
                      : <CircleX className="pt-wrong" size={18} aria-label={chosen === null ? "Not answered" : "Wrong"} />}
                    <span>{index + 1}. {question.prompt}</span>
                  </div>
                  <p>Your answer: {chosen === null ? "Not answered" : question.options[chosen]}</p>
                  {!right && <p>Correct answer: <strong>{question.options[question.answer]}</strong></p>}
                  <p className="muted">{question.explanation}</p>
                </li>
              );
            })}
          </ol>
        </section>

        <div className="pt-result-actions">
          <button type="button" className="button button-primary" onClick={onRestart}>Take the test again</button>
          <Link className="button button-secondary" href="/">Back to InterviewWin</Link>
        </div>
      </div>
    </main>
  );
}

function MonitorChip({ icon: Icon, label, value, state }: { icon: LucideIcon; label: string; value: string; state: "ok" | "bad" | "off" }) {
  return (
    <span className="pt-chip" data-state={state}>
      <Icon size={14} aria-hidden /> <span className="pt-chip-label">{label}</span> <strong>{value}</strong>
    </span>
  );
}

function Check({ icon: Icon, title, api, children }: { icon: LucideIcon; title: string; api: string; children: ReactNode }) {
  return (
    <div className="pt-check">
      <Icon size={20} aria-hidden />
      <div>
        <strong>{title}</strong>
        <code>{api}</code>
        <p>{children}</p>
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return <div className="pt-stat"><strong>{value}</strong><span>{label}</span></div>;
}

function Dialog({ title, tone = "warning", action, children }: { title: string; tone?: "warning" | "neutral"; action: ReactNode; children: ReactNode }) {
  return (
    <div className="pt-overlay">
      <div className="pt-dialog" role="alertdialog" aria-modal="true" aria-labelledby="pt-dialog-title" data-tone={tone}>
        {tone === "warning" && <TriangleAlert className="pt-dialog-icon" size={26} aria-hidden />}
        <h2 id="pt-dialog-title">{title}</h2>
        {children}
        <div className="pt-dialog-actions">{action}</div>
      </div>
    </div>
  );
}
