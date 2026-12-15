import type { LiveMessage } from "./protocol";
import { classifyQuestion, type QuestionKind } from "./question-kind";
import type { ScreenKind } from "./screen-debug";

/** One question and its answer in the desktop answer card's history (the "2 / 5" pager). */
export type AnswerEntry = {
  id: string; question: string; answer: string; done: boolean;
  /** The question's type, for the card's label and its follow-up chips. */
  kind?: QuestionKind;
  /** Time from the question to the first words on screen (or the whole answer when that is all we know), in ms. */
  latencyMs?: number;
  /** Names of the files, stories or repo files the answer drew on. */
  sources?: string[];
  /** Think mode: a screenshot the model reasoned about at length (a bug, a hard problem), since thinkingSince. */
  thinking?: boolean;
  thinkingSince?: number;
  /** What the screen was, for an answer from a screenshot ("debug": a bug in a project). */
  screenKind?: ScreenKind;
  /** Lines the fix removes that were on no screenshot or file the model saw: the card warns about them. */
  unverified?: string[];
};
const MAX_SOURCES = 3;

export const MAX_ANSWER_ENTRIES = 40;

/**
 * Keep the answer history in step with live events. A cancelled answer was superseded or failed,
 * so it is removed rather than left half-written in the history.
 */
export function reduceAnswerEntries(entries: AnswerEntry[], event: LiveMessage): AnswerEntry[] {
  switch (event.type) {
    case "question":
      return [...entries.filter(entry => entry.id !== event.generation_id), {
        id: event.generation_id, question: event.question, answer: "", done: false, kind: classifyQuestion(event.question),
        ...(event.thinking ? { thinking: true, thinkingSince: Date.now() } : {}), ...(event.screen_kind ? { screenKind: event.screen_kind } : {}),
      }].slice(-MAX_ANSWER_ENTRIES);
    case "metrics": {
      // The first-token report follows its question at once; it belongs to the newest unfinished answer.
      const firstToken = event.first_token_ms;
      if (firstToken === undefined || event.total_ms !== undefined) return entries;
      const index = entries.findLastIndex(entry => !entry.done && entry.latencyMs === undefined);
      return index < 0 ? entries : entries.map((entry, at) => at === index ? { ...entry, latencyMs: Math.max(0, Math.round(firstToken)) } : entry);
    }
    case "answer_delta":
      return entries.some(entry => entry.id === event.generation_id && !entry.done)
        ? entries.map(entry => entry.id === event.generation_id && !entry.done ? { ...entry, answer: entry.answer + event.text } : entry)
        : entries;
    case "answer_complete": {
      const sources = [...new Set((event.evidence || []).map(item => item.source_name).filter((name): name is string => typeof name === "string" && name.trim() !== ""))].slice(0, MAX_SOURCES);
      return entries.map(entry => entry.id === event.generation_id ? {
        ...entry, answer: event.answer, done: true,
        latencyMs: entry.latencyMs ?? (Number.isFinite(event.latency_ms) ? Math.max(0, Math.round(event.latency_ms)) : undefined),
        ...(sources.length ? { sources } : {}),
        ...(event.screen_kind ? { screenKind: event.screen_kind } : {}),
        ...(event.unverified?.length ? { unverified: event.unverified } : {}),
      } : entry);
    }
    case "answer_cancelled":
      return entries.filter(entry => entry.id !== event.generation_id);
    default:
      return entries;
  }
}

/**
 * Which entry the card shows. Following the latest moves with new answers;
 * once the user pages back, the view stays put until they jump to the latest again.
 */
export function visibleEntryIndex(count: number, selected: number | null): number {
  if (count === 0) return -1;
  if (selected === null) return count - 1;
  return Math.max(0, Math.min(count - 1, selected));
}

/**
 * The selection after paging by `delta` (‹ › buttons and Ctrl+Alt+←/→).
 * Reaching the newest answer goes back to following the latest (null).
 */
export function stepEntry(count: number, selected: number | null, delta: number): number | null {
  const index = visibleEntryIndex(count, selected);
  if (index < 0) return null;
  const next = Math.max(0, Math.min(count - 1, index + delta));
  return next >= count - 1 ? null : next;
}

/** One-tap follow-ups on an answer. Which ones show depends on the kind of answer. */
/** The follow-ups every answer type had first (the home page demo scripts these three). */
export type BasicRefineKind = "shorter" | "detail" | "example";
export type RefineKind = BasicRefineKind | "approach" | "code" | "tests" | "explain" | "optimize" | "requirements" | "estimates" | "tradeoffs" | "diagram" | "cause" | "next" | "hidden";
export type RefineOption = { kind: RefineKind; label: string };
export const REFINE_OPTIONS: ReadonlyArray<{ kind: BasicRefineKind; label: string }> = [
  { kind: "shorter", label: "Shorter" },
  { kind: "detail", label: "More detail" },
  { kind: "example", label: "Example" },
];
const CODE_REFINES: ReadonlyArray<RefineOption> = [
  { kind: "tests", label: "Test cases" },
  { kind: "explain", label: "Explain line by line" },
  { kind: "optimize", label: "Optimize" },
];
/** A hint or approach answer (the coding help setting) steps up the ladder. */
const LADDER_REFINES: ReadonlyArray<RefineOption> = [
  { kind: "approach", label: "Approach" },
  { kind: "code", label: "Full code" },
  { kind: "detail", label: "More detail" },
];
const DESIGN_REFINES: ReadonlyArray<RefineOption> = [
  { kind: "requirements", label: "Requirements" },
  { kind: "estimates", label: "Estimates" },
  { kind: "tradeoffs", label: "Trade-offs" },
  { kind: "diagram", label: "Diagram" },
];

/** A bug found from a screenshot: why it broke, and what to try when the fix did not work. */
const DEBUG_REFINES: ReadonlyArray<RefineOption> = [
  { kind: "cause", label: "Explain the cause" },
  { kind: "next", label: "Still broken?" },
];

/**
 * A coding problem answered from the screen: "Hidden tests fail?" looks at the same screens again in Think
 * mode, checking input reading, constraints and edge cases.
 */
const SCREEN_CODE_REFINES: ReadonlyArray<RefineOption> = [
  { kind: "hidden", label: "Hidden tests fail?" },
  { kind: "tests", label: "Test cases" },
  { kind: "optimize", label: "Optimize" },
];

/** Sent with the screens again when hidden test cases fail. */
export const HIDDEN_TESTS_NOTE = "My solution passes the sample tests but fails hidden test cases. Re-read the whole problem on these screenshots: the input format (how many test cases, how values are laid out), the output format, and every constraint. Find what makes it fail: wrong input reading or output format, a time limit (the complexity is too slow for the largest input), integer overflow, recursion depth, or an edge case. Then give the corrected complete code, and one line per thing you fixed.";

/** Sent with a fresh screenshot when the user says a fix did not work. */
export const STILL_BROKEN_NOTE = "I applied the fix from your last answer, but it is still broken. Look at this screen (the error or code as it is now) with everything you know about this project, find the next most likely cause, and give the exact fix. If you need to see more, say exactly what to capture.";

export function isBasicRefine(kind: RefineKind): kind is BasicRefineKind {
  return kind === "shorter" || kind === "detail" || kind === "example";
}

/** The button label for any follow-up. */
/** Every follow-up button, once each (Full code appears in two sets). */
export const ALL_REFINE_OPTIONS: ReadonlyArray<RefineOption> = [...REFINE_OPTIONS, ...CODE_REFINES, ...LADDER_REFINES, ...DESIGN_REFINES, ...DEBUG_REFINES, ...SCREEN_CODE_REFINES]
  .filter((option, index, all) => all.findIndex(other => other.kind === option.kind) === index);

export function refineLabel(kind: RefineKind): string {
  return ALL_REFINE_OPTIONS.find(option => option.kind === kind)?.label ?? kind;
}

export function hasCodeBlock(answer: string): boolean {
  return /```/.test(answer);
}

export function refineOptionsFor(entry: Pick<AnswerEntry, "answer" | "kind" | "screenKind">): ReadonlyArray<RefineOption> {
  if (entry.screenKind === "debug") return DEBUG_REFINES;
  if (entry.screenKind === "coding_problem" && hasCodeBlock(entry.answer)) return SCREEN_CODE_REFINES;
  if (hasCodeBlock(entry.answer)) return CODE_REFINES;
  if (entry.kind === "coding") return LADDER_REFINES;
  if (entry.kind === "system_design") return DESIGN_REFINES;
  return REFINE_OPTIONS;
}
const QUESTION_LIMIT = 600;

/**
 * The request sent for a follow-up. It names the prior topic so it stands alone if context is thin.
 * Phrased as an explicit follow-up (not a fresh interview question) so the answer cache and the model
 * both treat it as a new generation rather than a repeat of the original question.
 */
export function refinePrompt(kind: RefineKind, question: string): string {
  const asked = question.replace(/\s+/g, " ").trim().slice(0, QUESTION_LIMIT) || "the last question";
  switch (kind) {
    case "shorter": return `Follow-up rewrite — shorter: take your previous answer about [${asked}] and rewrite it in two or three sentences I can say out loud. Do not repeat the long version.`;
    case "detail": return `Follow-up rewrite — more detail: expand your previous answer about [${asked}] with the key reasoning, trade-offs, and details an interviewer would probe.`;
    case "example": return `Follow-up rewrite — example: give one concrete, real-world example that illustrates your previous answer about [${asked}].`;
    case "approach": return `Follow-up — approach: for [${asked}], give the approach as 3–5 numbered steps with the key idea, then time and space complexity. No full code yet.`;
    case "code": return `Follow-up — full code: for [${asked}], write the complete working solution now in one fenced code block, then one line on time and space complexity and one line on edge cases.`;
    case "tests": return `Follow-up — test cases: for the code in your previous answer about [${asked}], list 4–6 test cases including edge cases, each with its input and expected output, then dry-run the trickiest one step by step.`;
    case "explain": return `Follow-up — explain the code: walk through the code in your previous answer about [${asked}] block by block, in short lines I can say out loud, ending with its time and space complexity.`;
    case "optimize": return `Follow-up — optimize: improve the time or space complexity of the code in your previous answer about [${asked}] if possible. Show the optimized code, say what changed and the new complexity. If it is already optimal, say why.`;
    case "requirements": return `Follow-up — requirements: for the system design question [${asked}], list the functional and non-functional requirements, then 3–4 clarifying questions to ask the interviewer.`;
    case "estimates": return `Follow-up — estimates: for the system design question [${asked}], give a quick back-of-envelope estimate of traffic, storage and bandwidth, stating every assumption as a round number.`;
    case "tradeoffs": return `Follow-up — trade-offs: for the system design question [${asked}], give the three most important design trade-offs, each as the choice, the alternative, and why.`;
    case "diagram": return `Follow-up — diagram: for the system design question [${asked}], draw the high-level architecture as a plain-text box-and-arrow diagram in one fenced text block, then one short line per component.`;
    case "cause": return `Follow-up — explain the bug: for [${asked}], explain in simple words why this error happens, how the fix in your previous answer solves it, and how to avoid it next time. Keep the exact file and line names.`;
    case "hidden": return `Follow-up — hidden tests: ${HIDDEN_TESTS_NOTE} The problem: [${asked}].`;
    case "next": return `Follow-up — still broken: the fix in your previous answer for [${asked}] did not solve it. Give the next most likely causes in order; for each, what to check (the file and line, or the command to run) and the fix. End with the exact screenshots to take next if the cause is still unclear.`;
  }
}

/** "0.9s" or "12s": the latency chip on the answer card. */
export function latencyLabel(ms: number): string {
  return ms < 10000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms / 1000)}s`;
}

/** Green under 2 s, amber under 4 s, red beyond. */
export function latencyTone(ms: number): "fast" | "ok" | "slow" {
  return ms < 2000 ? "fast" : ms < 4000 ? "ok" : "slow";
}

/** What happened in a session, for the note shown after it ends. */
export type SessionStats = { answers: number; seconds: number };

export function sessionEndNotice(reason: string, stats: SessionStats, screenOnly = false): string {
  if (reason) return `Session ended: ${reason}`;
  if (screenOnly) return `MCQ test ended · ${stats.answers === 1 ? "1 answer" : `${stats.answers} answers`}. Each answered screenshot used 1 minute.`;
  const minutes = Math.round(stats.seconds / 60);
  const duration = minutes < 1 ? "under a minute" : `${minutes} min`;
  const answers = stats.answers === 1 ? "1 answer" : `${stats.answers} answers`;
  return `Session ended · ${duration} · ${answers}. Your answers are saved in Past Sessions.`;
}
