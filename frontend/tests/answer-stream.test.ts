import { describe, expect, it } from "vitest";
import { previewInterviewJson, providerUsage, readResponseStream } from "../lib/answer-stream";
import { completedEvent, incompleteEvent, sseEvent, textDelta } from "./fixtures/openai";

describe("incremental interview answers", () => {
  it("does not preview candidate narration or an incomplete question", () => {
    expect(previewInterviewJson('{"requests_answer":false,"answer":"hello')).toBeNull();
    expect(previewInterviewJson('{"requests_answer":true,"question":"what')).toBeNull();
  });
  it("decodes newlines, quotes and Unicode only after escapes are complete", () => {
    const prefix = '{"requests_answer":true,"speaker_role":"unknown","question":"Implement it","answer":"';
    expect(previewInterviewJson(prefix + '```js\\nconst x = \\"a\\";\\n'))?.toEqual({ question: "Implement it", speaker_role: "unknown", answer: '```js\nconst x = "a";\n' });
    expect(previewInterviewJson(prefix + 'word\\u20')?.answer).toBe("word");
    expect(previewInterviewJson(prefix + 'word\\u2014')?.answer).toBe("word—");
  });
  it("emits text before the provider stream is complete across split SSE envelopes", async () => {
    const encoder = new TextEncoder();
    let control!: ReadableStreamDefaultController<Uint8Array>;
    const response = new Response(new ReadableStream<Uint8Array>({ start(controller) { control = controller; } }));
    const seen: Array<[string, string]> = [];
    const reading = readResponseStream(response, (value, delta) => seen.push([value, delta]));
    const first = textDelta("Hello");
    control.enqueue(encoder.encode(first.slice(0, 17))); control.enqueue(encoder.encode(first.slice(17)));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(seen).toEqual([["Hello", "Hello"]]);
    control.enqueue(encoder.encode(textDelta(" world") + sseEvent({ type: "response.output_text.done", text: "Hello world" }) + completedEvent()));
    control.close();
    expect(await reading).toEqual({ text: "Hello world", status: "completed" });
    expect(seen.at(-1)).toEqual(["Hello world", " world"]);
  });
  it("reports a stream that stopped early and why", async () => {
    const response = new Response(textDelta('{"answer":"cut') + incompleteEvent("max_output_tokens"));
    expect(await readResponseStream(response, () => {})).toEqual({ text: '{"answer":"cut', status: "incomplete", incompleteReason: "max_output_tokens" });
  });
  it("treats a stream without an end event as failed, and a provider error as an error", async () => {
    expect((await readResponseStream(new Response(textDelta("partial")), () => {})).status).toBe("failed");
    await expect(readResponseStream(new Response(sseEvent({ type: "error", code: "server_error", message: "private upstream details" })), () => {})).rejects.toThrow("Provider stream failed");
  });
  it("includes a complete audio transcript while its answer is still streaming", () => {
    const raw = '{"transcript":"What is Python?","requests_answer":true,"speaker_role":"unknown","question":"What is Python?","answer":"Python is';
    expect(previewInterviewJson(raw)).toEqual({ transcript: "What is Python?", question: "What is Python?", speaker_role: "unknown", answer: "Python is" });
  });
  it("cancels the provider body when an invalid SSE envelope interrupts parsing", async () => {
    let cancelled = false;
    const response = new Response(new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new TextEncoder().encode("data: not-json\n\n")); },
      cancel() { cancelled = true; },
    }));
    await expect(readResponseStream(response, () => {})).rejects.toThrow();
    expect(cancelled).toBe(true);
  });
  it("keeps provider token counters separate from generated answer data", async () => {
    expect(providerUsage({ input_tokens: 120, output_tokens: 45, output_tokens_details: { reasoning_tokens: -1 }, secret: "ignored" })).toEqual({ input_tokens: 120, output_tokens: 45, thinking_tokens: 0 });
    expect(providerUsage({ secret: "ignored" })).toBeUndefined();
    const response = new Response(textDelta("reply") + completedEvent({ input_tokens: 100, output_tokens: 12, output_tokens_details: { reasoning_tokens: 7 } }));
    expect((await readResponseStream(response, () => {})).usage).toEqual({ input_tokens: 100, output_tokens: 12, thinking_tokens: 7 });
  });
});
