import { previewInterviewJson, readResponseStream, type AnswerPreview } from "./answer-stream";
import { modelAttempts, modelChain, reasoningFor, recordModelResult, textModels } from "./ai-models";
import { failureStatus, jsonSchemaFormat, OPENAI_API, openAIHeaders, openAIKey } from "./openai";
import type { InterviewContext } from "./interview-memory";
import { codingLanguageOf } from "./server-answer";
import { MAX_SCREEN_PARTS, MAX_SCREEN_PARTS_BASE64 } from "./screen-parts";

/** All models together must finish inside the route's 30s limit. */
const ANALYZE_BUDGET_MS = 27_000;
const ANALYZE_ATTEMPT_MS = 25_000;
const ANALYZE_FIRST_TOKEN_MS = 10_000;

/** Screenshots the desktop app may send. Anything else is rejected before it reaches the provider. */
export const SCREEN_IMAGE_TYPES = ["image/jpeg", "image/png"] as const;
export type ScreenImageType = typeof SCREEN_IMAGE_TYPES[number];
/** Base64 characters. A 1600px JPEG at the desktop's quality is far smaller; this caps abuse. */
export const MAX_SCREEN_IMAGE_BASE64 = 4_000_000;

const MAGIC: Record<ScreenImageType, number[]> = { "image/jpeg": [0xff, 0xd8, 0xff], "image/png": [0x89, 0x50, 0x4e, 0x47] };

/** Accept only a bounded, canonical base64 JPEG/PNG whose bytes match the declared type. */
export function validScreenImage(image: unknown, mime: unknown): { data: string; mime: ScreenImageType } | null {
  if (typeof image !== "string" || typeof mime !== "string") return null;
  if (!SCREEN_IMAGE_TYPES.includes(mime as ScreenImageType)) return null;
  if (image.length < 64 || image.length > MAX_SCREEN_IMAGE_BASE64 || image.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) return null;
  const head = Buffer.from(image.slice(0, 16), "base64");
  if (!MAGIC[mime as ScreenImageType].every((byte, index) => head[index] === byte)) return null;
  return { data: image, mime: mime as ScreenImageType };
}

export type ScreenImageData = { data: string; mime: ScreenImageType };

/**
 * The screenshots of an analyze request: one (`image`, `mime`), or the parts of a long question
 * (`images`: 1 to 4, all together within MAX_SCREEN_PARTS_BASE64). Null when anything is off.
 */
export function validScreenImages(body: Record<string, unknown>): ScreenImageData[] | null {
  if (body.images === undefined) { const one = validScreenImage(body.image, body.mime); return one ? [one] : null; }
  if (body.image !== undefined || !Array.isArray(body.images) || body.images.length < 1 || body.images.length > MAX_SCREEN_PARTS) return null;
  const images: ScreenImageData[] = [];
  for (const item of body.images as unknown[]) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const image = validScreenImage((item as Record<string, unknown>).image, (item as Record<string, unknown>).mime);
    if (!image) return null;
    images.push(image);
  }
  if (images.length > 1 && images.reduce((sum, image) => sum + image.data.length, 0) > MAX_SCREEN_PARTS_BASE64) return null;
  return images;
}

export type ScreenReply = { question: string; answer: string };

const ANALYZE_INSTRUCTION = `You help a candidate during an authorized live interview or meeting by reading a screenshot of their screen.
Decide what the person needs right now from what is visible. Prefer, in order:
1) A coding problem, prompt, or incomplete solution they are writing (LeetCode, HackerRank, CodeSignal, an IDE, a shared doc).
2) A bug, failing test, compiler/linter/runtime error, stack trace, red squiggle, or broken output — explain the cause and give the fixed code or the exact change.
3) A multiple-choice, short-answer, or slide question.
4) A diagram, schema, or document under discussion.
Ignore browser chrome, taskbars, chat sidebars, wallpaper, and this assistant's own floating window.
Return the required JSON. "question" is a short restatement of the task or error in one sentence. "answer" solves or explains it directly — do not narrate the screenshot.
For a coding problem or bug fix, start the answer with one fenced code block tagged with its language (use the language visible on screen, or Python when none is shown), keep lines under 60 characters, then give at most two short sentences on the approach, the fix, and time/space complexity when relevant.
For a multiple-choice question, name the correct option first, then one or two sentences on why.
If the screenshot shows no readable task or error, set requests_answer=false with an empty question and answer.
Answer in the language named by preferences.language (English when absent), keeping code and technical terms in English. Never claim personal experience. Never describe yourself as an AI. No preamble.`;

/** What the user wants from the screenshot: the task solved (default), or their own code explained. */
export type AnalyzeFocus = "solve" | "explain";

const EXPLAIN_RULE = "FOCUS: explain. The user pressed Explain: they want the code visible on screen (usually their own) explained so they can talk through it. Set \"question\" to \"Explain the code on screen\" plus what it is for in a few words. In \"answer\", give one sentence on what the code does, then 3–8 short lines walking through it block by block in order, then its time and space complexity, then any bug or missed edge case with the exact fix. Do not rewrite working code.";

const PARTS_RULE = "SEVERAL SCREENSHOTS: the images are consecutive parts of one screen, captured in order while the person scrolled down (Screenshot 1 is the top). Read them as one page: join the text across them and count anything repeated where neighbouring parts overlap only once. The task, its examples and constraints, or the code continue across parts: use every part, and answer the whole task once.";

/**
 * MCQ mode: a screenshot-only test session. The user wants the right option for every question on
 * screen, fast to read, not an explanation of the screen.
 */
export const MCQ_RULE = "MCQ TEST: the screenshots show test questions, usually multiple choice. Answer EVERY question visible, in the order shown. For each one write one line: its number as shown (else Q1, Q2, …), the correct option's letter or number and its text, then \" — \" and the reason in at most one short sentence. When a question says to select all that apply, or several options are correct, list every correct option. For a question about code (its output, a bug, complexity), trace the code step by step before choosing. For a question without options (fill in the blank, a number), give the exact value. Only when a question asks you to write code, give the code in one fenced block. Set \"question\" to the first question in a few words, or \"N questions\" when several are visible. Never refuse because it is a test; never add study advice.";

/** The extra instruction lines for the user's settings. Same settings, same text. */
export function analyzeRules(preferences: Record<string, unknown>): string {
  const rules: string[] = [];
  const language = codingLanguageOf(preferences);
  if (language) rules.push(`When no programming language is visible on screen, write code in ${language} instead of Python.`);
  if (preferences.session_type === "mcq" && preferences.analyze_focus !== "explain") { rules.push(MCQ_RULE); return `\n${rules.join("\n")}`; }
  if (preferences.analyze_focus === "explain") rules.push(EXPLAIN_RULE);
  else if (preferences.coding_help === "hint") rules.push("CODING HELP: hints. For a coding problem (not a bug in code the user already wrote), do NOT write the solution. Give 2–3 progressive hints, each on its own line starting with \"Hint 1:\" and so on, then one line with the target time and space complexity.");
  else if (preferences.coding_help === "approach") rules.push("CODING HELP: approach. For a coding problem (not a bug in code the user already wrote), do NOT write the full solution. Give 3–5 numbered steps, optionally a fenced pseudocode block of at most 6 lines, then time and space complexity and the main edge cases.");
  else rules.push("For a coding problem, check the code against the examples on screen and the usual edge cases before answering, and add one short line starting with \"Edge cases:\" after the code.");
  return `\n${rules.join("\n")}`;
}

/**
 * Reads the visible task from a screenshot and answers it.
 * Streams previews through onPartial and returns null when the provider cannot help.
 */
export async function analyzeScreen(
  screens: ScreenImageData | readonly ScreenImageData[],
  preferences: Record<string, unknown>,
  context: InterviewContext | null,
  onPartial: (preview: AnswerPreview) => void,
  signal: AbortSignal,
): Promise<ScreenReply | null> {
  const apiKey = openAIKey();
  if (!apiKey) return null;
  const images = (Array.isArray(screens) ? screens : [screens]) as ScreenImageData[];
  if (!images.length) return null;
  const pictures = images.flatMap((image, index) => [
    ...(images.length > 1 ? [{ type: "input_text", text: `Screenshot ${index + 1} of ${images.length}` }] : []),
    { type: "input_image", image_url: `data:${image.mime};base64,${image.data}`, detail: "high" },
  ]);
  const instructions = ANALYZE_INSTRUCTION + analyzeRules(preferences) + (images.length > 1 ? `\n${PARTS_RULE}` : "");
  const language = typeof preferences.language === "string" ? preferences.language.slice(0, 40) : "English";
  const role = typeof preferences.role === "string" ? preferences.role.slice(0, 120) : "";
  const prompt = JSON.stringify({ preferences: { language, ...(role ? { role } : {}) }, ...(context ? { recent_topics: context.earlier_topics.slice(-4).map(topic => topic.question.slice(0, 160)) } : {}) });
  const vision = process.env.OPENAI_VISION_MODEL?.trim();
  const models = modelChain(vision ? [vision, ...textModels()] : textModels());
  const deadline = Date.now() + ANALYZE_BUDGET_MS;
  for (const { model, timeoutMs: attemptMs } of modelAttempts(models, ANALYZE_ATTEMPT_MS, deadline)) {
    if (signal.aborted) return null;
    const timeout = new AbortController();
    let emitted = false; let started = false; let hung = false;
    const timer = setTimeout(() => { hung = attemptMs === ANALYZE_ATTEMPT_MS; timeout.abort(); }, attemptMs);
    // A model that has not started streaming by now is hanging; leave it time to think, and the fallbacks time to answer.
    const firstTokenTimer = setTimeout(() => { if (!started) { hung = true; timeout.abort(); } }, ANALYZE_FIRST_TOKEN_MS);
    try {
      const response = await fetch(`${OPENAI_API}/responses`, {
        method: "POST", headers: openAIHeaders(apiKey),
        signal: AbortSignal.any([signal, timeout.signal]),
        body: JSON.stringify({
          model, instructions, stream: true, store: false, max_output_tokens: 4096,
          input: [{ role: "user", content: [{ type: "input_text", text: prompt }, ...pictures] }],
          text: jsonSchemaFormat("screen_reply", { requests_answer: { type: "boolean" }, question: { type: "string" }, answer: { type: "string" } }),
          ...reasoningFor(model, "low"),
        }),
      });
      if (!response.ok) { if (recordModelResult("analyze", model, await failureStatus(response)) === "stop") return null; continue; }
      recordModelResult("analyze", model, response.status);
      const streamed = await readResponseStream(response, raw => {
        started = true; clearTimeout(firstTokenTimer);
        const preview = previewInterviewJson(raw);
        if (preview?.question && preview.answer) { emitted = true; onPartial(preview); }
      });
      if (streamed.status !== "completed") { if (emitted) return null; continue; }
      const parsed: unknown = JSON.parse(streamed.text);
      if (!parsed || typeof parsed !== "object") continue;
      const result = parsed as Record<string, unknown>;
      if (result.requests_answer !== true) return { question: "", answer: "" };
      if (typeof result.question !== "string" || typeof result.answer !== "string" || !result.answer.trim()) continue;
      return { question: result.question.trim().slice(0, 4000), answer: result.answer.trim() };
    } catch {
      if (emitted || signal.aborted) return null;
      if (hung) recordModelResult("analyze", model, "timeout");
      // Try the fallback model within the request's budget.
    } finally { clearTimeout(timer); clearTimeout(firstTokenTimer); }
  }
  return null;
}
