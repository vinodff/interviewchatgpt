import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "../app/api/[...path]/route";
import { generateAnswer } from "../lib/server-answer";
import { InterviewMemory } from "../lib/interview-memory";
import { modelChain, resetModelHealth } from "../lib/ai-models";
import { completedEvent, incompleteEvent, openAIError, openAIIncomplete, openAIReply, openAIStream, textDelta } from "./fixtures/openai";

const fetchMock = vi.fn<typeof fetch>();
const request = (path: string, body?: unknown, extra: Record<string, string> = {}) => new NextRequest(`https://workspace.test/api/${path}`, {
  method: body === undefined ? "GET" : "POST", headers: { "X-InterviewPilot": "1", ...extra },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const params = (path: string) => ({ params: Promise.resolve({ path: path.split("/") }) });
const reply = (value: Record<string, unknown>) => openAIReply(value);
/** Provider replies that report token usage, so the answer records which model produced it. */
const USAGE = { input_tokens: 10, output_tokens: 5 };
const streamed = (value: Record<string, unknown>) => openAIStream(value, { usage: USAGE });
const answered = (value: Record<string, unknown>) => openAIReply(value, USAGE);
const sent = (call = 0) => JSON.parse(String(fetchMock.mock.calls[call][1]?.body));
const modelOf = (init?: RequestInit) => { try { return String(JSON.parse(String(init?.body)).model ?? ""); } catch { return ""; } };
const models = () => fetchMock.mock.calls.map(call => modelOf(call[1]));
const ANSWER = { requests_answer: true, speaker_role: "unknown", question: "What is Python?", answer: "Python is a high-level programming language." };
const aborted = () => new DOMException("Aborted", "AbortError");
/** A provider request that never answers until it is cancelled. */
const hang = (init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(aborted())));
/** A provider request that answers after a delay unless it is cancelled first. */
const after = (ms: number, make: () => Response, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
  const timer = setTimeout(() => resolve(make()), ms);
  init?.signal?.addEventListener("abort", () => { clearTimeout(timer); reject(aborted()); });
});
/** Answers each provider request by model; models without a handler report high demand. */
const byModel = (handlers: Record<string, (init: RequestInit | undefined, call: number) => Response | Promise<Response>>) => {
  const calls: Record<string, number> = {};
  fetchMock.mockImplementation(async (_url, init) => {
    const model = modelOf(init); calls[model] = (calls[model] ?? 0) + 1;
    const handler = handlers[model];
    return handler ? handler(init, calls[model]) : new Response("busy", { status: 503 });
  });
};
beforeEach(() => { resetModelHealth(); vi.clearAllMocks(); vi.stubGlobal("fetch", fetchMock); vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "browser"); vi.stubEnv("OPENAI_API_KEY", "test-only-placeholder"); vi.spyOn(console, "error").mockImplementation(() => undefined); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); fetchMock.mockReset(); vi.restoreAllMocks(); });

describe("standalone answer boundary", () => {
  it.each(["Database means?", "SQL means", "Python means"])("keeps original keyword prompt %s and requests a simple relevant example", async speech => {
    fetchMock.mockResolvedValueOnce(reply({ requests_answer: true, speaker_role: "unknown", question: "What does this topic mean?", answer: "A definition with a relevant example.", evidence_indices: [] }));
    await POST(request("live/answer", { question: speech }), params("live/answer"));
    const payload = sent();
    expect(JSON.parse(payload.input)).toMatchObject({ latest_speech: speech, standalone_topic_request: expect.stringContaining("Explain") });
    expect(payload.instructions).toContain("Include exactly one short, simple, relevant example");
  });
  it("honors the example preference without overriding an explicit spoken request", async () => {
    fetchMock.mockResolvedValueOnce(reply({ requests_answer: true, speaker_role: "unknown", question: "What is SQL?", answer: "SQL is a language for working with relational databases." }));
    await POST(request("live/answer", { question: "SQL means", preferences: { include_simple_example: false } }), params("live/answer"));
    const system = sent().instructions;
    expect(system).toContain("Do not add an unsolicited example"); expect(system).not.toContain("Include exactly one short, simple, relevant example");
  });
  it("does not ask the provider to turn a clear candidate offer into an answer", async () => {
    const response = await POST(request("live/answer", { question: "I can describe polymorphism", request_focus: "describe polymorphism" }), params("live/answer"));
    expect(await response.json()).toMatchObject({ requests_answer: false, speaker_role: "unknown", answer: "" }); expect(fetchMock).not.toHaveBeenCalled();
  });
  it("keeps original narration beside an unverified focus hint", async () => {
    fetchMock.mockResolvedValueOnce(reply({ requests_answer: false, speaker_role: "user", question: "", answer: "", evidence_indices: [] }));
    const speech = "The interviewer asked what is polymorphism";
    await POST(request("live/answer", { question: speech, request_focus: "what is polymorphism" }), params("live/answer"));
    const input = JSON.parse(sent().input);
    expect(input.latest_speech).toBe(speech); expect(input.possible_request_focus).toBe("what is polymorphism");
  });
  it("attaches only actually used evidence, bounds its indices, and avoids blanket citations", async () => {
    const evidence = [{ id: "resume", text: "Alex lists DBMS as a skill." }, { id: "notes", text: "A DBMS is software for managing databases." }];
    fetchMock.mockResolvedValueOnce(reply({ requests_answer: true, speaker_role: "unknown", question: "What is DBMS?", answer: "A DBMS manages a database.", evidence_indices: [1, 1, -1, 99] }));
    const response = await POST(request("live/answer", { question: "What is DBMS?", evidence }), params("live/answer"));
    expect((await response.json()).evidence.map((item: { id: string }) => item.id)).toEqual(["notes"]);
    fetchMock.mockResolvedValueOnce(reply({ requests_answer: true, speaker_role: "unknown", question: "What is DBMS?", answer: "A DBMS manages a database.", evidence_indices: [] }));
    const general = await POST(request("live/answer", { question: "What is DBMS?", evidence }), params("live/answer"));
    expect((await general.json()).evidence).toEqual([]);
  });
  it.each([null, [], { question: 42 }, { question: "" }, { question: "Why?", evidence: {} }, { question: "Why?", preferences: [] }])("rejects malformed inputs before contacting AI: %j", async body => {
    const response = await POST(request("live/answer", body), params("live/answer"));
    expect(response.status).toBe(400); expect(fetchMock).not.toHaveBeenCalled();
  });
  it("does not report successful server persistence for browser records", async () => {
    expect((await POST(request("projects", { name: "Project" }), params("projects"))).status).toBe(404);
  });
  it("checks cross-site access and reports missing provider credentials", async () => {
    expect((await POST(request("live/answer", { question: "What is Python?" }, { origin: "https://attacker.test" }), params("live/answer"))).status).toBe(403);
    vi.stubEnv("OPENAI_API_KEY", "");
    expect((await POST(request("live/answer", { question: "What is Python?" }), params("live/answer"))).status).toBe(503);
    const response = await GET(request("health"), params("health"));
    expect(await response.json()).toMatchObject({ ai_configured: false });
  });
  it("accepts the actual browser host when Next uses a different internal request hostname", async () => {
    fetchMock.mockResolvedValueOnce(reply({ requests_answer: true, speaker_role: "unknown", question: "Why?", answer: "A relevant answer for this question." }));
    const response = await POST(request("live/answer", { question: "Why?" }, { host: "127.0.0.1:3013", origin: "http://127.0.0.1:3013" }), params("live/answer"));
    expect(response.status).toBe(200);
  });
  it("passes code context and returns an answer even when speaker identity is uncertain", async () => {
    fetchMock.mockResolvedValueOnce(reply({ requests_answer: true, speaker_role: "unknown", question: "Explain the earlier function", answer: "It uses a set to track previously seen values." }));
    const response = await POST(request("live/answer", { question: "Okay I see, explain that code", history: [{ question: "Find duplicates in JavaScript", answer: "```js\nconst seen = new Set();\n```" }] }), params("live/answer"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ requests_answer: true, speaker_role: "unknown", answer: expect.stringContaining("set") });
    const payload = sent();
    expect(payload.input).toContain("new Set()");
    expect(payload.instructions).toContain("NEVER suppress");
    expect(String(fetchMock.mock.calls[0][0])).not.toContain("test-only-placeholder");
  });
  it("does not turn candidate narration into an unrelated answer", async () => {
    fetchMock.mockResolvedValueOnce(reply({ requests_answer: false, speaker_role: "user", question: "", answer: "" }));
    const response = await POST(request("live/answer", { question: "I used Redis to cache our customer records." }), params("live/answer"));
    expect(await response.json()).toMatchObject({ requests_answer: false, answer: "" });
  });
  it("reports upstream failure instead of a generic fabricated answer", async () => {
    fetchMock.mockResolvedValue(new Response("provider private error", { status: 429 }));
    const response = await POST(request("live/answer", { question: "What is quantum entanglement?" }), params("live/answer"));
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("provider private error");
  });
  it("rejects truncated model output", async () => {
    fetchMock.mockImplementation(async () => openAIIncomplete("incomplete"));
    expect(await generateAnswer("Implement a parser")).toBeNull();
  });
  it("does not switch models after an answer preview has started", async () => {
    const partial = '{"requests_answer":true,"speaker_role":"unknown","question":"Why?","answer":"A useful partial answer';
    fetchMock.mockResolvedValueOnce(new Response(textDelta(partial) + completedEvent(), { headers: { "Content-Type": "text/event-stream" } }));
    const preview = vi.fn();
    expect(await generateAnswer("Why?", {}, [], [], [], preview)).toBeNull();
    expect(preview).toHaveBeenCalled(); expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("reports a provider-stopped stream accurately without presenting a partial answer as complete", async () => {
    const partial = '{"requests_answer":true,"speaker_role":"unknown","question":"Implement a stack","answer":"A partial implementation';
    fetchMock.mockResolvedValueOnce(new Response(textDelta(partial) + incompleteEvent("content_filter")));
    const response = await POST(request("live/answer", { question: "Implement a stack", stream: true }), params("live/answer"));
    const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
    expect(events.at(-1)).toMatchObject({ type: "error", detail: expect.stringContaining("stopped before finishing") });
    expect(events.some(event => event.type === "complete")).toBe(false); expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("falls back to the backup model with the same fast settings", async () => {
    fetchMock.mockResolvedValueOnce(new Response("unavailable", { status: 503 })).mockResolvedValueOnce(reply({ requests_answer: true, speaker_role: "unknown", question: "What is Python?", answer: "Python is a high-level programming language." }));
    expect(await generateAnswer("What is Python?")).toMatchObject({ requests_answer: true });
    expect(models()).toEqual(["gpt-6-luna", "gpt-5.6-luna"]);
    expect([sent(0).reasoning, sent(1).reasoning]).toEqual([{ effort: "none" }, { effort: "none" }]);
  });
  it("asks only GPT-6 Luna when it is healthy", async () => {
    byModel({ "gpt-6-luna": () => streamed(ANSWER) });
    const reply = await generateAnswer("What is Python?", {}, [], [], [], vi.fn());
    expect(reply).toMatchObject({ answer: ANSWER.answer, usage: { model: "gpt-6-luna", input_tokens: 10, output_tokens: 5 } });
    expect(models()).toEqual(["gpt-6-luna"]); expect(sent().stream).toBe(true);
  });
  it("asks the backup when GPT-6 Luna is overloaded", async () => {
    byModel({ "gpt-5.6-luna": () => streamed(ANSWER) });
    const response = await POST(request("live/answer", { question: "What is Python?", stream: true }), params("live/answer"));
    const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
    expect(events.at(-1)).toMatchObject({ type: "complete", answer: ANSWER.answer });
    // The main model is asked alone first; the backup only after it refused.
    expect(models()).toEqual(["gpt-6-luna", "gpt-5.6-luna"]);
  });
  it("answers code at once, without reasoning, with room for a long answer", async () => {
    const CODE = { requests_answer: true, speaker_role: "unknown", question: "Check if a string is a palindrome in Python", answer: "```python\ndef is_palindrome(s):\n    return s == s[::-1]\n```" };
    byModel({ "gpt-6-luna": () => streamed(CODE) });
    const reply = await generateAnswer("Can you write the Python code for palindrome or not", {}, [], [], [], vi.fn());
    expect(reply).toMatchObject({ usage: { model: "gpt-6-luna" } }); expect(models()).toEqual(["gpt-6-luna"]);
    expect(sent().max_output_tokens).toBe(2048); expect(sent().reasoning).toEqual({ effort: "none" });
  });
  it("races the backup for a slow code answer after 2s instead of waiting on one model", async () => {
    vi.useFakeTimers();
    try {
      const CODE = { requests_answer: true, speaker_role: "unknown", question: "Reverse a linked list", answer: "```java\nNode reverse(Node head) { return head; }\n```" };
      byModel({ "gpt-6-luna": init => hang(init), "gpt-5.6-luna": init => after(600, () => streamed(CODE), init) });
      const pending = generateAnswer("Write a function to reverse a linked list in Java", {}, [], [], [], vi.fn());
      await vi.advanceTimersByTimeAsync(2_700);
      expect(await pending).toMatchObject({ usage: { model: "gpt-5.6-luna" } });
    } finally { vi.useRealTimers(); }
  });
  it("gives a Smart answer longer to reason before racing the backup", async () => {
    vi.useFakeTimers();
    try {
      byModel({ "gpt-6-luna": init => after(3_500, () => streamed(ANSWER), init), "gpt-5.6-luna": init => after(100, () => streamed(ANSWER), init) });
      const pending = generateAnswer("What is Python?", { answer_model: "smart" }, [], [], [], vi.fn());
      await vi.advanceTimersByTimeAsync(3_600);
      expect(await pending).toMatchObject({ usage: { model: "gpt-6-luna" } }); expect(models()).toEqual(["gpt-6-luna"]);
      expect(sent().reasoning).toEqual({ effort: "low" });
    } finally { vi.useRealTimers(); }
  });
  it("does not wait out a hanging main model: the backup starts after 2s", async () => {
    vi.useFakeTimers();
    try {
      byModel({ "gpt-6-luna": init => hang(init), "gpt-5.6-luna": init => after(800, () => streamed(ANSWER), init) });
      const pending = generateAnswer("What is Python?", {}, [], [], [], vi.fn());
      await vi.advanceTimersByTimeAsync(3_300);
      expect(await pending).toMatchObject({ answer: ANSWER.answer, usage: { model: "gpt-5.6-luna" } });
      // The slow model lost the race; that is not a hang, so it keeps its place for the next question.
      expect(modelChain(["gpt-6-luna", "gpt-5.6-luna"])[0]).toBe("gpt-6-luna");
    } finally { vi.useRealTimers(); }
  });
  it("keeps the main model's answer when it starts streaming before the backup", async () => {
    vi.useFakeTimers();
    try {
      byModel({ "gpt-6-luna": init => after(2_800, () => streamed(ANSWER), init), "gpt-5.6-luna": init => after(1_000, () => streamed(ANSWER), init) });
      const pending = generateAnswer("What is Python?", {}, [], [], [], vi.fn());
      await vi.advanceTimersByTimeAsync(4_000);
      expect(await pending).toMatchObject({ usage: { model: "gpt-6-luna" } });
    } finally { vi.useRealTimers(); }
  });
  it("asks the model that answered on the next question instead of the refused one", async () => {
    byModel({ "gpt-5.6-luna": () => answered(ANSWER) });
    await generateAnswer("What is Python?");
    fetchMock.mockClear();
    await generateAnswer("What is Python?");
    expect(models()).toEqual(["gpt-5.6-luna"]);
  });
  it("asks the overloaded models once more when every model refused quickly", async () => {
    byModel({ "gpt-6-luna": (_init, call) => call === 2 ? answered(ANSWER) : new Response("busy", { status: 503 }) });
    expect(await generateAnswer("What is Python?")).toMatchObject({ requests_answer: true, usage: { model: "gpt-6-luna" } });
    expect(models().filter(model => model === "gpt-6-luna")).toHaveLength(2);
  });
  it("keeps every attempt inside the browser's wait when all models hang", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation((_url, init) => hang(init));
      let settled = false;
      const pending = generateAnswer("What is Python?").finally(() => { settled = true; });
      await vi.advanceTimersByTimeAsync(21_900);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(200);
      // 8s for the main model, 8s for the backup, then both retried in the 6s left of the 22s budget.
      expect(await pending).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally { vi.useRealTimers(); }
  });
  it.each([
    ["an invalid key", () => openAIError(401, "invalid_api_key")],
    ["an exhausted quota", () => openAIError(429, "insufficient_quota")],
  ])("stops at once when the provider refuses the account for %s", async (_reason, make) => {
    fetchMock.mockImplementation(async () => make());
    expect(await generateAnswer("What is Python?")).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("does not retry rate-limited models", async () => {
    fetchMock.mockImplementation(async () => openAIError(429, "rate_limit_exceeded"));
    expect(await generateAnswer("What is Python?")).toBeNull();
    expect(models()).toEqual(["gpt-6-luna", "gpt-5.6-luna"]);
  });
  it("passes exact earlier code through structured memory after recent history rolls over", async () => {
    const memory = new InterviewMemory();
    memory.recordAnswer("original", "Implement reversal in Python without recursion", "```python\ndef reverse(items):\n    return items[::-1]\n```");
    for (let i = 0; i < 7; i++) memory.recordAnswer(`e${i}`, "Explain that approach", "The original function returns a reversed copy.");
    fetchMock.mockResolvedValueOnce(reply({ requests_answer: true, speaker_role: "unknown", question: "Explain that code", answer: "It returns a new reversed sequence." }));
    const response = await POST(request("live/answer", { question: "Explain that code", interview_context: memory.context() }), params("live/answer"));
    expect(response.status).toBe(200);
    const payload = sent();
    const context = JSON.parse(payload.input).interview_memory;
    expect(context.code_artifacts[0].code).toContain("return items[::-1]");
    expect(context.active_task.constraints.join(" ")).toContain("without recursion");
    expect(payload.instructions).toContain("ASSISTANT SUGGESTIONS");
  });
  it("rejects an unsupported structured memory schema", async () => {
    const response = await POST(request("live/answer", { question: "Why?", interview_context: { version: 99 } }), params("live/answer"));
    expect(response.status).toBe(400); expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each(["In Go", "In C++", "In C#"])("reserves code output capacity for short contextual conversion %s", async question => {
    const memory = new InterviewMemory(); memory.recordAnswer("a", "Implement reversal in Python", "```python\ndef reverse(xs):\n    return xs[::-1]\n```");
    fetchMock.mockResolvedValueOnce(reply({ requests_answer: true, speaker_role: "unknown", question, answer: "A converted implementation." }));
    await generateAnswer(question, {}, [], [], [], undefined, undefined, memory.context());
    expect(sent().max_output_tokens).toBe(2048);
  });
});

describe("authenticated backend proxy", () => {
  beforeEach(() => { vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "backend"); vi.stubEnv("BACKEND_INTERNAL_URL", "http://127.0.0.1:8001"); });
  it.each([401, 403, 404, 409, 422, 500])("preserves backend HTTP %i without falling back to fake success", async status => {
    fetchMock.mockResolvedValueOnce(Response.json({ detail: "Refused" }, { status }));
    const response = await GET(request("auth/me"), params("auth/me"));
    expect(response.status).toBe(status);
  });
  it("preserves cookies and forwards authentication to local backends", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ id: "user" }, { headers: { "Set-Cookie": "session=opaque; HttpOnly; Secure" } }));
    const response = await GET(request("auth/me", undefined, { cookie: "session=incoming" }), params("auth/me"));
    expect(response.headers.get("Set-Cookie")).toContain("session=opaque");
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get("cookie")).toBe("session=incoming");
    expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:8001/api/auth/me");
  });
});
