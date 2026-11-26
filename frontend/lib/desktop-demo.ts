import { REFINE_OPTIONS, type RefineKind, type SessionStats } from "./desktop-answers";
import { DEMO_ANSWERS, DEMO_FALLBACK_ANSWER, DEMO_LINES, type DemoAnswer, type DemoLine } from "./desktop-demo-script";

/**
 * The home page preview of the desktop app plays a scripted session through the real overlay.
 * This module is the script's clock and content lookup; it has no timers or React.
 */
export type DemoSpeaker = "interviewer" | "user";
export type DemoStep =
  | { at: number; type: "listening" }
  /** A transcript line growing word by word; `final` marks its last word. */
  | { at: number; type: "speech"; line: number; role: DemoSpeaker; text: string; final: boolean }
  /** The interviewer finished line `line`, a question: the AI answers it (or queues it). */
  | { at: number; type: "ask"; line: number; answer: number };

export type DemoTiming = {
  /** "Starting your audio…" before the session is listening. */
  startup: number;
  wordMs: number;
  /** From the end of a question until the AI recognises it. */
  askDelay: number;
  /** From recognising a question until the first words of its answer. */
  firstTokenMs: number;
  chunkMs: number;
  wordsPerChunk: number;
};

export const DEMO_TIMING: DemoTiming = { startup: 1100, wordMs: 170, askDelay: 450, firstTokenMs: 600, chunkMs: 45, wordsPerChunk: 2 };
/** Quiet time after the last line before the conversation plays again. */
export const DEMO_LOOP_PAUSE_MS = 5000;

/** Every step of the scripted conversation, in time order. */
export function buildDemoScript(lines: readonly DemoLine[] = DEMO_LINES, timing: DemoTiming = DEMO_TIMING): DemoStep[] {
  const steps: DemoStep[] = [{ at: timing.startup, type: "listening" }];
  let at = timing.startup;
  lines.forEach((line, index) => {
    at += line.pauseBefore;
    const words = line.text.split(/\s+/).filter(Boolean);
    words.forEach((_, count) => {
      at += timing.wordMs;
      steps.push({ at, type: "speech", line: index, role: line.role, text: words.slice(0, count + 1).join(" "), final: count === words.length - 1 });
    });
    if (line.asks !== undefined) steps.push({ at: at + timing.askDelay, type: "ask", line: index, answer: line.asks });
  });
  return steps;
}

/** An answer split into the small pieces it streams in. Joined, the pieces are the answer exactly. */
export function answerChunks(answer: string, wordsPerChunk = DEMO_TIMING.wordsPerChunk): string[] {
  const words = answer.split(/(?<=\s)(?=\S)/).filter(Boolean);
  const size = Math.max(1, Math.floor(wordsPerChunk));
  const chunks: string[] = [];
  for (let index = 0; index < words.length; index += size) chunks.push(words.slice(index, index + size).join(""));
  return chunks;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The prepared answer a typed or picked question is about, or null. Keywords match at word starts ("timeout" finds "timeouts"). */
export function matchDemoAnswer(text: string, answers: readonly DemoAnswer[] = DEMO_ANSWERS): number | null {
  const asked = text.toLowerCase().replace(/’/g, "'");
  let bestIndex: number | null = null;
  let bestScore = 0;
  for (const [index, answer] of answers.entries()) {
    const score = answer.keywords.filter(keyword => new RegExp(`\\b${escape(keyword.toLowerCase())}`).test(asked)).length;
    if (score > bestScore) { bestIndex = index; bestScore = score; }
  }
  return bestIndex;
}

export type DemoReply = { question: string; answer: string };

/** What the preview answers for a question it heard or was typed. */
export function demoReply(text: string): DemoReply {
  const index = matchDemoAnswer(text);
  if (index === null) return { question: text.trim(), answer: DEMO_FALLBACK_ANSWER };
  return { question: DEMO_ANSWERS[index].question, answer: DEMO_ANSWERS[index].answer };
}

const REFINE_PREFIX = new RegExp(`^(?:${REFINE_OPTIONS.map(option => escape(option.label)).join("|")}): `);

/** A one-tap follow-up ("Shorter", "More detail", "Example") on an answer the card shows. */
export function demoRefine(kind: RefineKind, question: string): DemoReply {
  const base = question.replace(REFINE_PREFIX, "").trim();
  const label = REFINE_OPTIONS.find(option => option.kind === kind)?.label ?? kind;
  const index = matchDemoAnswer(base);
  return { question: `${label}: ${base}`, answer: index === null ? DEMO_FALLBACK_ANSWER : DEMO_ANSWERS[index].followups[kind] };
}

/** The note after a preview session. Unlike the app's, it does not claim anything was saved. */
export function demoEndNotice(stats: SessionStats): string {
  const answers = stats.answers === 1 ? "1 answer" : `${stats.answers} answers`;
  return `Preview ended · ${answers}. In the desktop app, every session is saved to Past Sessions.`;
}

/** A believable microphone/system level (RMS) for the toolbar's listening wave. */
export function demoLevel(speaking: boolean, random: () => number = Math.random): number {
  return speaking ? 0.03 + random() * 0.17 : 0.0003 + random() * 0.0005;
}
