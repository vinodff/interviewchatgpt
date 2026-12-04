import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../app/api/[...path]/route";
import { enhancedWav } from "../lib/quiet-audio";
import { transcribeMicrophone } from "../lib/server-transcription";
import { InterviewMemory } from "../lib/interview-memory";
import { resetModelHealth } from "../lib/ai-models";
import { completedEvent, incompleteEvent, openAIError, openAIReply, openAIStream, textDelta, transcription } from "./fixtures/openai";
const fetchMock = vi.fn<typeof fetch>();
const audio = enhancedWav(Int16Array.from({ length: 1600 }, (_, i) => Math.round(30 * Math.sin(i / 5)))).audio;
const request = (body: unknown, origin = "https://workspace.test") => new NextRequest("https://workspace.test/api/live/transcribe", { method: "POST", headers: { "Content-Type": "application/json", "X-InterviewPilot": "1", Origin: origin }, body: JSON.stringify(body) });
const params = { params: Promise.resolve({ path: ["live", "transcribe"] }) };
const urls = () => fetchMock.mock.calls.map(call => String(call[0]));
const form = (call = 0) => fetchMock.mock.calls[call][1]?.body as FormData;
const answerBody = (call: number) => JSON.parse(String(fetchMock.mock.calls[call][1]?.body));
const fastAnswer = (extra: Record<string, unknown> = {}) => request({ audio, fast_answer: true, preferences: {}, prefix: "", interview_context: new InterviewMemory().context(), ...extra });
beforeEach(() => { resetModelHealth(); vi.clearAllMocks(); vi.stubGlobal("fetch", fetchMock); vi.spyOn(console, "error").mockImplementation(() => undefined); vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "browser"); vi.stubEnv("OPENAI_API_KEY", "test-only-placeholder"); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
describe("bounded audio transcription boundary", () => {
  it.each([{}, { audio: 12 }, { audio: "invalid" }, { audio: "a".repeat(256068) }])("rejects malformed or oversized audio before provider access", async body => {
    expect((await POST(request(body), params)).status).toBe(400); expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects cross-site audio and overlarge request bodies", async () => {
    expect((await POST(request({ audio }, "https://attacker.test"), params)).status).toBe(403);
    expect((await POST(request({ audio: "a".repeat(400001) }), params)).status).toBe(413); expect(fetchMock).not.toHaveBeenCalled();
  });
  it("uploads the WAV with a server-only key and returns only the transcript", async () => {
    fetchMock.mockResolvedValueOnce(transcription("What is a dictionary?"));
    const response = await POST(request({ audio }), params); expect(await response.json()).toEqual({ text: "What is a dictionary?" });
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://api.openai.com/v1/audio/transcriptions"); expect(String(url)).not.toContain("placeholder");
    expect(new Headers(options?.headers).get("authorization")).toBe("Bearer test-only-placeholder");
    expect(form().get("model")).toBe("gpt-transcribe"); expect(form().get("language")).toBe("en");
    expect(Buffer.from(await (form().get("file") as Blob).arrayBuffer()).toString("base64")).toBe(audio);
    expect(String(form().get("prompt"))).toContain("DBMS");
  });
  it("allows empty speech and rejects invalid generated data", async () => {
    fetchMock.mockResolvedValueOnce(transcription("")); expect(await transcribeMicrophone(audio, new AbortController().signal)).toBe("");
    fetchMock.mockImplementation(async () => Response.json({ text: 42 }));
    expect(await transcribeMicrophone(audio, new AbortController().signal)).toBeNull();
  });
  it("bounds provider failures without exposing diagnostics or inventing speech", async () => {
    fetchMock.mockImplementation(async () => new Response("private provider diagnostic", { status: 503 }));
    const response = await POST(request({ audio }), params); expect(response.status).toBe(503);
    // Each transcription model once, then once more after the overload.
    expect(JSON.stringify(await response.json())).not.toContain("private provider"); expect(fetchMock).toHaveBeenCalledTimes(4);
  });
  it("transcribes with the backup model while the first is overloaded", async () => {
    fetchMock.mockResolvedValueOnce(openAIError(503)).mockResolvedValueOnce(transcription("What is a dictionary?"));
    expect(await transcribeMicrophone(audio, new AbortController().signal)).toBe("What is a dictionary?");
    expect(fetchMock.mock.calls.map((_, index) => form(index).get("model"))).toEqual(["gpt-transcribe", "gpt-4o-mini-transcribe"]);
  });
  it("stops at once when the account has no quota left", async () => {
    fetchMock.mockResolvedValue(openAIError(429, "insufficient_quota"));
    expect(await transcribeMicrophone(audio, new AbortController().signal)).toBeNull(); expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("transcribes the clip, then answers its text with bounded context", async () => {
    const value = { requests_answer: true, question: "What is a dictionary?", answer: "A dictionary maps keys to values.", speaker_role: "unknown", evidence_indices: [] };
    fetchMock.mockResolvedValueOnce(transcription("What is a dictionary?")).mockResolvedValueOnce(openAIReply(value));
    const response = await POST(fastAnswer(), params);
    expect(await response.json()).toMatchObject({ text: "What is a dictionary?", reply: { requests_answer: true, answer: value.answer } });
    expect(urls()).toEqual(["https://api.openai.com/v1/audio/transcriptions", "https://api.openai.com/v1/responses"]);
    const payload = answerBody(1);
    expect(payload.model).toBe("gpt-6-luna"); expect(payload.max_output_tokens).toBe(2048);
    expect(JSON.parse(payload.input)).toMatchObject({ latest_speech: "What is a dictionary?", audio_prefix: "", overlap: false });
    expect(JSON.stringify(payload)).not.toContain(audio.slice(0, 64));
  });
  it("joins the carried question prefix to the new clip", async () => {
    const value = { requests_answer: true, question: "How does polymorphism work?", answer: "One interface, many types.", speaker_role: "unknown", evidence_indices: [] };
    fetchMock.mockResolvedValueOnce(transcription("polymorphism work?")).mockResolvedValueOnce(openAIReply(value));
    const response = await POST(fastAnswer({ prefix: "Can you tell me how", overlap: true }), params);
    expect((await response.json()).text).toBe("polymorphism work?");
    expect(JSON.parse(answerBody(1).input)).toMatchObject({ latest_speech: "Can you tell me how polymorphism work?", audio_prefix: "Can you tell me how", overlap: true });
  });
  it("answers nothing for a silent clip without asking the answer model", async () => {
    fetchMock.mockResolvedValueOnce(transcription(""));
    const response = await POST(fastAnswer(), params);
    expect(await response.json()).toMatchObject({ text: "", reply: { requests_answer: false } }); expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("rejects invalid fast-answer context before contacting the provider", async () => {
    expect((await POST(request({ audio, fast_answer: true, preferences: {}, prefix: "", interview_context: { version: 99 } }), params)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("does not answer a candidate capability statement but answers it after a carried question prefix", async () => {
    const value = { requests_answer: true, question: "Describe polymorphism", answer: "Polymorphism uses one interface for multiple types.", speaker_role: "unknown", evidence_indices: [] };
    fetchMock.mockResolvedValueOnce(transcription("I can describe polymorphism"));
    const response = await POST(fastAnswer({ stream: true }), params);
    const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
    expect(events.map(event => event.type)).toEqual(["complete"]); expect(events[0].reply).toMatchObject({ requests_answer: false, speaker_role: "unknown" });
    expect(fetchMock).toHaveBeenCalledOnce();
    fetchMock.mockResolvedValueOnce(transcription("I can describe polymorphism")).mockResolvedValueOnce(openAIReply(value));
    const continued = await POST(fastAnswer({ prefix: "Can you tell me how" }), params);
    expect((await continued.json()).reply.requests_answer).toBe(true);
  });
  it("uses the backup answer model when the main one fails before a preview", async () => {
    const value = { requests_answer: true, question: "What is a dictionary?", answer: "A dictionary maps keys to values.", speaker_role: "unknown", evidence_indices: [] };
    fetchMock.mockResolvedValueOnce(transcription("What is a dictionary?")).mockResolvedValueOnce(openAIError(503)).mockResolvedValueOnce(openAIReply(value));
    const response = await POST(fastAnswer(), params);
    expect(response.status).toBe(200); expect(fetchMock).toHaveBeenCalledTimes(3);
    expect([answerBody(1).model, answerBody(2).model]).toEqual(["gpt-6-luna", "gpt-5.6-luna"]);
  });
  it("streams an audio answer preview, with its transcript, before the answer completes", async () => {
    const encoder = new TextEncoder(); let provider!: ReadableStreamDefaultController<Uint8Array>;
    fetchMock.mockResolvedValueOnce(transcription("What is Python?")).mockResolvedValueOnce(new Response(new ReadableStream<Uint8Array>({ start(controller) { provider = controller; } })));
    const response = await POST(fastAnswer({ stream: true }), params);
    const reader = response.body!.getReader(); const decoder = new TextDecoder();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    provider.enqueue(encoder.encode(textDelta('{"requests_answer":true,"question":"What is Python?","answer":"Python is')));
    const preview = JSON.parse(decoder.decode((await reader.read()).value).trim());
    expect(preview).toMatchObject({ type: "preview", text: "What is Python?", reply: { requests_answer: true, answer: "Python is" } });
    provider.enqueue(encoder.encode(textDelta(' a programming language.","speaker_role":"unknown","evidence_indices":[]}') + completedEvent())); provider.close();
    let rest = "";
    while (true) { const { value, done } = await reader.read(); if (done) break; rest += decoder.decode(value); }
    expect(rest.trim().split("\n").map(line => JSON.parse(line)).at(-1)).toMatchObject({ type: "complete", text: "What is Python?", reply: { answer: "Python is a programming language." } });
  });
  it("reports a truncated audio answer instead of completing or retrying an already visible answer", async () => {
    const raw = '{"requests_answer":true,"question":"What is Python?","answer":"Python is';
    fetchMock.mockResolvedValueOnce(transcription("What is Python?")).mockResolvedValueOnce(new Response(textDelta(raw) + incompleteEvent()));
    const response = await POST(fastAnswer({ stream: true }), params);
    const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
    expect(events.map(event => event.type)).toEqual(["preview", "error"]); expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("keeps a streamed answer stream's raw provider events out of the response", async () => {
    const value = { requests_answer: true, question: "What is Python?", answer: "Python is a programming language.", speaker_role: "unknown", evidence_indices: [] };
    fetchMock.mockResolvedValueOnce(transcription("What is Python?")).mockResolvedValueOnce(openAIStream(value));
    const text = await (await POST(fastAnswer({ stream: true }), params)).text();
    expect(text).not.toContain("response.output_text.delta"); expect(text).toContain('"type":"complete"');
  });
});
