/**
 * A practice exam that behaves like a proctored online test, so candidates can rehearse under the same rules.
 *
 * Four browser signals decide whether the candidate is still on the exam:
 *  - window `blur`: the exam window lost focus (another app or window was clicked, Alt+Tab, developer tools)
 *  - window `focus`: the exam window is active again
 *  - Page Visibility API (`visibilitychange`): the exam tab was hidden (tab switch, minimize) or shown again
 *  - Fullscreen API (`fullscreenchange`): the exam left or re-entered fullscreen
 *
 * The candidate is "present" while the window has focus, the tab is visible and (where the browser supports it)
 * the page is fullscreen. Leaving starts one violation. Every further signal before the candidate is back joins
 * that same violation, so a tab switch (which both blurs the window and hides the tab) counts once.
 * Reaching MAX_VIOLATIONS submits the test.
 */

export const TEST_DURATION_MS = 15 * 60_000;
export const MAX_VIOLATIONS = 3;
/**
 * Leaving again this soon after coming back continues the previous violation. Closing a window or a notification
 * can bounce focus (focus, blur, focus within milliseconds); that bounce is not a second violation.
 */
export const REJOIN_MS = 1000;

export type PracticeQuestion = {
  id: string;
  topic: string;
  prompt: string;
  options: readonly string[];
  /** Index into options. */
  answer: number;
  explanation: string;
};

export const PRACTICE_QUESTIONS: readonly PracticeQuestion[] = [
  {
    id: "binary-search",
    topic: "DSA",
    prompt: "What is the worst-case time complexity of binary search on a sorted array of n elements?",
    options: ["O(n)", "O(log n)", "O(n log n)", "O(1)"],
    answer: 1,
    explanation: "Each comparison halves the remaining range, so it takes about log₂ n steps.",
  },
  {
    id: "lifo",
    topic: "DSA",
    prompt: "Which data structure follows Last In, First Out (LIFO) order?",
    options: ["Queue", "Stack", "Linked list", "Heap"],
    answer: 1,
    explanation: "The last item pushed onto a stack is the first one popped.",
  },
  {
    id: "quicksort-worst",
    topic: "DSA",
    prompt: "What is the worst-case time complexity of quicksort?",
    options: ["O(n log n)", "O(n)", "O(n²)", "O(log n)"],
    answer: 2,
    explanation: "If the pivot is always the smallest or largest element, every partition removes only one element.",
  },
  {
    id: "having",
    topic: "DBMS",
    prompt: "Which SQL clause filters groups after GROUP BY?",
    options: ["WHERE", "HAVING", "ORDER BY", "LIMIT"],
    answer: 1,
    explanation: "WHERE filters rows before grouping; HAVING filters the groups that GROUP BY produces.",
  },
  {
    id: "second-normal-form",
    topic: "DBMS",
    prompt: "A table is in 1NF and no non-key column depends on only part of a candidate key. Which normal form is it in, at least?",
    options: ["2NF", "3NF", "BCNF", "4NF"],
    answer: 0,
    explanation: "2NF is 1NF with no partial dependency. 3NF also removes transitive dependencies.",
  },
  {
    id: "round-robin",
    topic: "Operating systems",
    prompt: "Which CPU scheduling algorithm gives every process a fixed time slice in turn?",
    options: ["First come, first served", "Shortest job first", "Round robin", "Priority scheduling"],
    answer: 2,
    explanation: "Round robin cycles through the ready queue, giving each process one time quantum per turn.",
  },
  {
    id: "deadlock",
    topic: "Operating systems",
    prompt: "Which of these is NOT one of the four necessary conditions for a deadlock?",
    options: ["Mutual exclusion", "Hold and wait", "Circular wait", "Preemption"],
    answer: 3,
    explanation: "The condition is no preemption. If resources can be preempted, a deadlock cannot hold.",
  },
  {
    id: "osi-routing",
    topic: "Networking",
    prompt: "Which OSI layer routes packets between different networks?",
    options: ["Data link", "Network", "Transport", "Session"],
    answer: 1,
    explanation: "The network layer (layer 3) handles logical addressing and routing, for example with IP.",
  },
  {
    id: "http-404",
    topic: "Web",
    prompt: "Which HTTP status code means the requested resource was not found?",
    options: ["200", "301", "404", "500"],
    answer: 2,
    explanation: "404 Not Found. 200 is OK, 301 is a permanent redirect and 500 is a server error.",
  },
  {
    id: "python-set",
    topic: "Python",
    prompt: "What does print(len({1, 2, 2, 3})) print?",
    options: ["4", "3", "2", "An error"],
    answer: 1,
    explanation: "A set keeps only unique values, so it holds {1, 2, 3}.",
  },
  {
    id: "java-final",
    topic: "Java",
    prompt: "Which keyword stops a Java class from being extended?",
    options: ["static", "final", "abstract", "private"],
    answer: 1,
    explanation: "A final class cannot have subclasses, for example java.lang.String.",
  },
  {
    id: "workers",
    topic: "Aptitude",
    prompt: "6 workers finish a job in 10 days. Working at the same rate, how many days do 15 workers need?",
    options: ["4", "5", "6", "25"],
    answer: 0,
    explanation: "The job is 6 × 10 = 60 worker-days, and 60 ÷ 15 = 4 days.",
  },
];

export type ProctorSignal = "blur" | "focus" | "hidden" | "visible" | "fullscreen-exit" | "fullscreen-enter";
export type ViolationKind = "left-window" | "tab-hidden" | "exited-fullscreen";

export type Violation = {
  kinds: ViolationKind[];
  /** Milliseconds since the test started. */
  at: number;
  /** When the candidate was back on the test; null while still away. */
  returnedAt: number | null;
};

export type ProctorLogEntry = {
  at: number;
  signal: ProctorSignal;
  /** The 1-based violation number this signal started, or null when it started none. */
  started: number | null;
};

export type ProctorState = {
  focused: boolean;
  visible: boolean;
  fullscreen: boolean;
  /** False when the browser has no Fullscreen API (for example iPhone Safari); fullscreen is then not checked. */
  requireFullscreen: boolean;
  violations: Violation[];
  log: ProctorLogEntry[];
};

const SIGNAL_EFFECT: Record<ProctorSignal, Partial<Pick<ProctorState, "focused" | "visible" | "fullscreen">>> = {
  blur: { focused: false },
  focus: { focused: true },
  hidden: { visible: false },
  visible: { visible: true },
  "fullscreen-exit": { fullscreen: false },
  "fullscreen-enter": { fullscreen: true },
};

/** The signals that mean the candidate left. The others mean they came back. */
const SIGNAL_KIND: Partial<Record<ProctorSignal, ViolationKind>> = {
  blur: "left-window",
  hidden: "tab-hidden",
  "fullscreen-exit": "exited-fullscreen",
};

export function startProctor(view: { focused: boolean; visible: boolean; fullscreen: boolean; requireFullscreen: boolean }): ProctorState {
  return { ...view, violations: [], log: [] };
}

/** On the test: window focused, tab visible, and fullscreen where the browser supports it. */
export function isPresent(state: Pick<ProctorState, "focused" | "visible" | "fullscreen" | "requireFullscreen">): boolean {
  return state.focused && state.visible && (state.fullscreen || !state.requireFullscreen);
}

/**
 * Apply one browser signal. `at` is milliseconds since the test started. A signal that changes nothing (a second
 * blur, the fullscreenchange that follows Start) returns the same state object and is not logged.
 */
export function applySignal(state: ProctorState, signal: ProctorSignal, at: number): ProctorState {
  const effect = SIGNAL_EFFECT[signal];
  const keys = Object.keys(effect) as (keyof typeof effect)[];
  if (keys.every(key => state[key] === effect[key])) return state;
  const next: ProctorState = { ...state, ...effect };
  const kind = SIGNAL_KIND[signal];
  const last = state.violations.at(-1);
  const open = last && last.returnedAt === null ? last : undefined;
  let violations = state.violations;
  let started: number | null = null;
  if (kind && !isPresent(next)) {
    if (open) {
      // Still away from an earlier signal: the same absence, not a new violation.
      if (!open.kinds.includes(kind)) violations = [...violations.slice(0, -1), { ...open, kinds: [...open.kinds, kind] }];
    } else if (last && last.returnedAt !== null && at - last.returnedAt <= REJOIN_MS) {
      // Left again right after coming back: reopen the previous violation.
      const kinds = last.kinds.includes(kind) ? last.kinds : [...last.kinds, kind];
      violations = [...violations.slice(0, -1), { ...last, kinds, returnedAt: null }];
    } else {
      violations = [...violations, { kinds: [kind], at, returnedAt: null }];
      started = violations.length;
    }
  } else if (open && isPresent(next)) {
    violations = [...violations.slice(0, -1), { ...open, returnedAt: at }];
  }
  return { ...next, violations, log: [...state.log, { at, signal, started }] };
}

export type ProctorReport = {
  violations: number;
  /** Absences that hid the tab: a tab switch or a minimized browser. */
  tabSwitches: number;
  /** Absences where the window lost focus but the tab stayed visible: another app or window was used. */
  windowLeaves: number;
  fullscreenExits: number;
  /** Total time away. An absence still open at the end runs until `endAt`. */
  awayMs: number;
};

export function proctorReport(state: ProctorState, endAt: number): ProctorReport {
  const has = (violation: Violation, kind: ViolationKind) => violation.kinds.includes(kind);
  return {
    violations: state.violations.length,
    tabSwitches: state.violations.filter(v => has(v, "tab-hidden")).length,
    windowLeaves: state.violations.filter(v => has(v, "left-window") && !has(v, "tab-hidden")).length,
    fullscreenExits: state.violations.filter(v => has(v, "exited-fullscreen")).length,
    awayMs: state.violations.reduce((total, v) => total + Math.max(0, (v.returnedAt ?? endAt) - v.at), 0),
  };
}

const KIND_LABEL: Record<ViolationKind, string> = {
  "exited-fullscreen": "Exited fullscreen",
  "tab-hidden": "Switched to another tab or minimized the browser",
  "left-window": "Left the exam window (another app or window took focus)",
};

/** A tab switch also blurs the window, so "left the window" is dropped when the tab was hidden. */
export function describeViolation(kinds: readonly ViolationKind[]): string {
  return kinds
    .filter(kind => !(kind === "left-window" && kinds.includes("tab-hidden")))
    .map((kind, index) => (index === 0 ? KIND_LABEL[kind] : KIND_LABEL[kind][0].toLowerCase() + KIND_LABEL[kind].slice(1)))
    .join(", then ");
}

const SIGNAL_LABEL: Record<ProctorSignal, string> = {
  blur: "Window lost focus (blur)",
  focus: "Window active again (focus)",
  hidden: "Tab hidden (visibilitychange)",
  visible: "Tab visible again (visibilitychange)",
  "fullscreen-exit": "Left fullscreen (fullscreenchange)",
  "fullscreen-enter": "Back in fullscreen (fullscreenchange)",
};

export function signalLabel(signal: ProctorSignal): string {
  return SIGNAL_LABEL[signal];
}

export function scoreAnswers(questions: readonly PracticeQuestion[], answers: readonly (number | null)[]) {
  const correct = questions.filter((question, index) => answers[index] === question.answer).length;
  const attempted = answers.filter(answer => answer !== null).length;
  return { correct, attempted, total: questions.length };
}

/** mm:ss. A countdown rounds up so it never shows 00:00 while time is left. */
export function formatClock(ms: number, round: "down" | "up" = "down"): string {
  const seconds = Math.max(0, round === "up" ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

/** "under 1s", "45s", "2m 05s". */
export function formatDuration(ms: number): string {
  if (ms > 0 && ms < 1000) return "under 1s";
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}
