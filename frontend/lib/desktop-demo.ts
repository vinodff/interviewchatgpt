import { ALL_REFINE_OPTIONS, isBasicRefine, refineLabel, type RefineKind, type SessionStats } from "./desktop-answers";
import { DEMO_ANSWERS, DEMO_CLIP, DEMO_FALLBACK_ANSWER, DEMO_LINES, type DemoAnswer, type DemoLine } from "./desktop-demo-script";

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

/** Every step of the scripted conversation, in time order. A line's words are spread evenly over its duration. */
export function buildDemoScript(lines: readonly DemoLine[] = DEMO_LINES, timing: DemoTiming = DEMO_TIMING): DemoStep[] {
  const steps: DemoStep[] = [{ at: timing.startup, type: "listening" }];
  let at = timing.startup;
  lines.forEach((line, index) => {
    const start = at + line.pauseBefore;
    const words = line.text.split(/\s+/).filter(Boolean);
    const duration = line.durationMs ?? words.length * timing.wordMs;
    words.forEach((_, count) => {
      steps.push({ at: start + Math.round(duration * (count + 1) / words.length), type: "speech", line: index, role: line.role, text: words.slice(0, count + 1).join(" "), final: count === words.length - 1 });
    });
    at = start + duration;
    if (line.asks !== undefined) steps.push({ at: at + timing.askDelay, type: "ask", line: index, answer: line.asks });
  });
  return steps;
}

/** How long one pass of the conversation lasts after "Starting your audio…", which only the first pass waits for. */
export function demoRoundMs(steps: readonly DemoStep[] = buildDemoScript(), timing: DemoTiming = DEMO_TIMING): number {
  return steps.length ? steps[steps.length - 1].at - timing.startup : 0;
}

/**
 * Where the call clip should be, in seconds, at script time `at` (ms): the first question starts
 * when the interviewer starts talking in the clip, and every exchange after it takes one loop.
 */
export function demoClipSeconds(at: number, lines: readonly DemoLine[] = DEMO_LINES, timing: DemoTiming = DEMO_TIMING, clip = DEMO_CLIP): number {
  const firstLine = timing.startup + (lines[0]?.pauseBefore ?? 0);
  const ms = at - firstLine + clip.interviewer.from;
  return (((ms % clip.loopMs) + clip.loopMs) % clip.loopMs) / 1000;
}

/** Who is talking at this point of the clip (seconds), or null between turns. */
export function clipSpeaker(seconds: number, clip = DEMO_CLIP): DemoSpeaker | null {
  const ms = seconds * 1000;
  if (ms >= clip.interviewer.from && ms < clip.interviewer.to) return "interviewer";
  if (ms >= clip.candidate.from && ms < clip.candidate.to) return "user";
  return null;
}

/** How far ahead (+) or behind (-) a looping clip is, in seconds, taking the shorter way around the loop. */
export function clipDrift(current: number, target: number, length: number): number {
  if (!(length > 0)) return current - target;
  const ahead = (((current - target) % length) + length) % length;
  return ahead > length / 2 ? ahead - length : ahead;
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

const REFINE_PREFIX = new RegExp(`^(?:${ALL_REFINE_OPTIONS.map(option => escape(option.label)).join("|")}): `);

/** A one-tap follow-up ("Shorter", "More detail", "Example") on an answer the card shows. */
export function demoRefine(kind: RefineKind, question: string): DemoReply {
  const base = question.replace(REFINE_PREFIX, "").trim();
  const label = refineLabel(kind);
  const index = matchDemoAnswer(base);
  // The demo scripts the three basic follow-ups; the code and design ones get the general reply.
  return { question: `${label}: ${base}`, answer: index === null || !isBasicRefine(kind) ? DEMO_FALLBACK_ANSWER : DEMO_ANSWERS[index].followups[kind] };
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
