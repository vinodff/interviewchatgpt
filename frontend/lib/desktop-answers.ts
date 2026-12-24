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

/** The model asks the candidate for missing personal facts outside the spoken answer. */
export const PRIVATE_NOTE = "[For you]";
export function isPrivateNote(answer: string): boolean {
  return answer.trimStart().startsWith(PRIVATE_NOTE);
}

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
export const HIDDEN_TESTS_NOTE = "My solution passes the sample tests but fails hidden test cases. Recheck the problem and the selected solution against the visible input format, output format and constraints. Look for a small counterexample. If you find one, show the expected and actual behavior, then give the corrected code and its cost. If you can’t establish a failure, label the leading hypothesis and ask for the smallest missing detail. Never claim access to hidden cases.";

/** Sent with a fresh screenshot when the user says a fix did not work. */
export const STILL_BROKEN_NOTE = "I applied the fix but it is still broken. Compare the fresh screenshot with the last proposed fix. State what changed and what is still uncertain. Choose one next check that distinguishes the likely causes. Give an exact patch only if the relevant lines are visible or supplied. Otherwise request the smallest useful capture.";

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
const QUESTION_LIMIT = 500;

/**
 * The request sent for a follow-up. It names the prior topic so it stands alone if context is thin.
 * Phrased as an explicit follow-up (not a fresh interview question) so the answer cache and the model
 * both treat it as a new generation rather than a repeat of the original question.
 */
export function refinePrompt(kind: RefineKind, question: string): string {
  const asked = question.replace(/\s+/g, " ").trim().slice(0, QUESTION_LIMIT) || "the last question";
  switch (kind) {
    case "shorter": return `Follow-up rewrite — shorter: [${asked}] Rewrite the selected answer in one or two sentences I can say aloud. Keep the main point and only the most useful supporting detail. Skip bullets and new examples.`;
    case "detail": return `Follow-up rewrite — more detail: [${asked}] Go one level deeper into the selected answer. Pick the least explained step or the trade-off the interviewer is likely to ask about. Explain why it matters, using the same situation. Begin with the new detail and skip the recap.`;
    case "example": return `Follow-up rewrite — example: [${asked}] Give just one small example of the selected point. Show the starting situation, what happens and what changes. Use a hypothetical unless a real experience is supported. Do not restate the full answer.`;
    case "approach": return `Follow-up — approach: [${asked}] Move from hints to the approach for the selected problem. Explain the key idea and walk through a tiny input in the order I’d implement it. Include the cost and the edge case most likely to matter. Omit solution code. This replaces hint mode for this turn.`;
    case "code": return `Follow-up — full code: [${asked}] Move to full code for the selected problem now, replacing hints or approach. Keep the agreed language and constraints. Give one complete, language-tagged code block first. Follow it with a short explanation of the key decision, cost and one useful boundary case, unless I asked for code alone.`;
    case "tests": return `Follow-up — test cases: [${asked}] For the selected solution, give compact input and expected-output pairs covering typical input, boundaries and the most likely failure. Explain the one test that could expose a subtle bug. Include any important side effect to check. Never imply you ran the tests.`;
    case "explain": return `Follow-up — explain the code: [${asked}] Walk through the selected code in execution order. For each meaningful line, describe what changes and why. Group trivial syntax. Trace one value through the tricky step and finish with the cost if relevant. Do not generate a replacement solution.`;
    case "optimize": return `Follow-up — optimize: [${asked}] For the selected code, name the current bottleneck and what must stay the same. Tell me whether the cost can improve under those constraints. Show revised code only for a real improvement. Explain what a faster or smaller alternative would cost, including mutation or behavior changes.`;
    case "requirements": return `Follow-up — requirements: [${asked}] For this design, separate what users must do from the reliability and performance goals. Ask only the clarifying questions that change a real decision. Explain briefly what depends on each answer. Leave estimates until requested.`;
    case "estimates": return `Follow-up — estimates: [${asked}] Use round, clearly labeled assumptions for reads, writes and storage. Include bandwidth when it affects the choice. Show the units and one short calculation per estimate. End with the design implication. Never present an assumed number as measured traffic.`;
    case "tradeoffs": return `Follow-up — trade-offs: [${asked}] Start with the most consequential choice for this design. Say what you’d pick, what it buys, what it costs and which assumption would change the decision. Cover additional trade-offs only if they materially change the system.`;
    case "diagram": return `Follow-up — diagram: [${asked}] Draw one compact plain-text diagram of the main request path in a fenced text block. Label the branch or fallback that matters most. Then give a short spoken walkthrough of that path without listing every box again.`;
    case "cause": return `Follow-up — explain the bug: [${asked}] Explain the selected error as a short chain from input to failure. Say how the proposed change addresses that cause and how to confirm it. Keep verified file names and line numbers. If the earlier fix was only a hypothesis, say so.`;
    case "hidden": return `Follow-up — hidden tests: ${HIDDEN_TESTS_NOTE} The problem: [${asked}].`;
    case "next": return `Follow-up — still broken: the fix for [${asked}] did not solve it. Give one check that distinguishes the likely causes. Say what to capture next if the evidence is missing. Never repeat the same fix unchanged.`;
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
