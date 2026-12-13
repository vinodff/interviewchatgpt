import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const account = vi.hoisted(() => ({ supabase: {} as unknown, auth: vi.fn() }));
vi.mock("../lib/server-supabase", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/server-supabase")>(),
  getServerSupabase: () => account.supabase,
  getAuthenticatedUser: account.auth,
}));
import { POST } from "../app/api/[...path]/route";
import { generateAnswer } from "../lib/server-answer";
import { analyzeScreen, validScreenImage, validScreenImages } from "../lib/server-analyze";
import { resetModelHealth } from "../lib/ai-models";
import { openAIReply, openAIStream } from "./fixtures/openai";

const fetchMock = vi.fn<typeof fetch>();
const request = (path: string, body: unknown, extra: Record<string, string> = {}) => new NextRequest(`https://workspace.test/api/${path}`, { method: "POST", headers: { "X-InterviewPilot": "1", ...extra }, body: JSON.stringify(body) });
const params = (path: string) => ({ params: Promise.resolve({ path: path.split("/") }) });
const reply = (value: Record<string, unknown>) => openAIReply(value);
const sse = (value: Record<string, unknown>) => openAIStream(value);
const sent = (call = 0) => JSON.parse(String(fetchMock.mock.calls[call][1]?.body));
const system = (call = 0) => sent(call).instructions as string;
const input = (call = 0) => JSON.parse(sent(call).input);
const ok = { requests_answer: true, speaker_role: "unknown", question: "What is Python?", answer: "Python is a readable programming language.", evidence_indices: [] };
// Smallest real headers: JPEG starts FF D8 FF, PNG starts 89 50 4E 47.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)]).toString("base64");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(56, 2)]).toString("base64");

const signedIn = (minutesUsed = 2, id = `user-${Math.random()}`) => ({ authId: id, token: "t", user: { id, minute_limit: 10, minutes_used: minutesUsed } });
beforeEach(() => { resetModelHealth();
  vi.clearAllMocks(); vi.stubGlobal("fetch", fetchMock); vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "browser"); vi.stubEnv("OPENAI_API_KEY", "test-only-placeholder"); vi.spyOn(console, "error").mockImplementation(() => undefined);
  account.supabase = {}; account.auth.mockResolvedValue(signedIn());
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("desktop session settings in the answer prompt", () => {
  it("answers in the chosen language and passes session settings to the model", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("What is Python?", { language: "Hindi", session_type: "meeting", custom_instructions: "Use bullet points", humanize: true, answer_model: "smart" });
    expect(input().preferences).toMatchObject({ language: "Hindi", session_type: "meeting", custom_instructions: "Use bullet points" });
    expect(input().preferences).not.toHaveProperty("answer_model");
    expect(system()).toContain("language named by preferences.language");
    expect(system()).toContain("MEETING MODE");
    expect(system()).toContain("Humanize");
    expect(system()).toContain("custom_instructions are the user's own style");
  });

  it("puts the settings and the resume before the question, so the provider can reuse them from its prompt cache", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    const resume = { id: "resume:r1", source_id: "r1", project_id: null, source_name: "Resume.pdf", text: "Built BizPilot AI.", locator: "Whole resume", score: 0.95, verified_contribution: false };
    await generateAnswer("Tell me about yourself", { language: "English" }, [resume]);
    expect(Object.keys(input()).slice(0, 3)).toEqual(["preferences", "evidence", "latest_speech"]);
    expect(input().evidence[0]).toMatchObject({ locator: "Whole resume", text: "Built BizPilot AI." });
  });

  it("adds no session rules for the web workspace's existing preferences", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("What is Python?", { role: "SWE" });
    expect(system()).not.toContain("Humanize");
    expect(system()).not.toContain("live work meeting");
    expect(system()).not.toContain("custom_instructions are");
  });

  it("caps custom instructions at 2000 characters", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("What is Python?", { custom_instructions: "x".repeat(5000) });
    expect(input().preferences.custom_instructions).toHaveLength(2000);
  });

  it("lets GPT-6 Luna reason for Smart and answer at once otherwise", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok)).mockResolvedValueOnce(reply(ok));
    await generateAnswer("What is Python?", { answer_model: "smart" });
    await generateAnswer("What is Python?", { answer_model: "fast" });
    expect([sent(0).model, sent(1).model]).toEqual(["gpt-6-luna", "gpt-6-luna"]);
    expect([sent(0).reasoning, sent(1).reasoning]).toEqual([{ effort: "low" }, { effort: "none" }]);
  });

  it("never lets a caller choose an arbitrary model name", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("What is Python?", { answer_model: "gpt-ultra-unbounded" });
    expect(sent().model).toBe("gpt-6-luna"); expect(sent().reasoning).toEqual({ effort: "none" });
  });
});

describe("screenshot validation", () => {
  it("accepts real JPEG and PNG headers only for their declared type", () => {
    expect(validScreenImage(JPEG, "image/jpeg")).toEqual({ data: JPEG, mime: "image/jpeg" });
    expect(validScreenImage(PNG, "image/png")).toEqual({ data: PNG, mime: "image/png" });
    expect(validScreenImage(PNG, "image/jpeg")).toBeNull();
    expect(validScreenImage(JPEG, "image/gif")).toBeNull();
    expect(validScreenImage("not base64!", "image/jpeg")).toBeNull();
    expect(validScreenImage(42, "image/jpeg")).toBeNull();
  });

  it("accepts one to eight parts of a long question, all valid and within the total size", () => {
    expect(validScreenImages({ image: JPEG, mime: "image/jpeg" })).toEqual([{ data: JPEG, mime: "image/jpeg" }]);
    expect(validScreenImages({ images: [{ image: JPEG, mime: "image/jpeg" }, { image: PNG, mime: "image/png" }] })).toHaveLength(2);
    expect(validScreenImages({ images: Array(8).fill({ image: JPEG, mime: "image/jpeg" }) })).toHaveLength(8);
    expect(validScreenImages({ images: Array(9).fill({ image: JPEG, mime: "image/jpeg" }) })).toBeNull();
    expect(validScreenImages({ images: [] })).toBeNull();
    expect(validScreenImages({ images: [{ image: JPEG, mime: "image/jpeg" }, { image: PNG, mime: "image/jpeg" }] })).toBeNull();
    expect(validScreenImages({ images: [{ image: JPEG, mime: "image/jpeg" }, "x"] })).toBeNull();
    expect(validScreenImages({ image: JPEG, mime: "image/jpeg", images: [{ image: JPEG, mime: "image/jpeg" }] })).toBeNull();
    const large = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1_400_000, 3)]).toString("base64");
    expect(validScreenImages({ images: [{ image: large, mime: "image/jpeg" }, { image: large, mime: "image/jpeg" }] })).toBeNull();
  });
});

describe("live/analyze route", () => {
  it("rejects a bad image before contacting the AI provider", async () => {
    const response = await POST(request("live/analyze", { image: PNG, mime: "image/jpeg" }), params("live/analyze"));
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses cross-site requests", async () => {
    const response = await POST(request("live/analyze", { image: JPEG, mime: "image/jpeg" }, { origin: "https://attacker.test" }), params("live/analyze"));
    expect(response.status).toBe(403);
  });

  it("streams the task found on screen and its answer", async () => {
    fetchMock.mockResolvedValueOnce(sse({ requests_answer: true, question: "Reverse a list", answer: "```python\nxs[::-1]\n```" }));
    const response = await POST(request("live/analyze", { image: JPEG, mime: "image/jpeg", preferences: { language: "English" } }), params("live/analyze"));
    expect(response.headers.get("Content-Type")).toContain("application/x-ndjson");
    const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
    expect(events.at(-1)).toMatchObject({ type: "complete", question: "Reverse a list", answer: "```python\nxs[::-1]\n```" });
    const body = sent();
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://api.openai.com/v1/responses");
    expect(body).toMatchObject({ model: "gpt-6-luna", stream: true, store: false, text: { format: { type: "json_schema", strict: true } } });
    expect(body.input[0].content[1]).toEqual({ type: "input_image", image_url: `data:image/jpeg;base64,${JPEG}`, detail: "high" });
  });

  it("reads the parts of a long question in order, as one page", async () => {
    fetchMock.mockResolvedValueOnce(sse({ requests_answer: true, question: "Merge intervals", answer: "```python\nmerge(xs)\n```" }));
    const response = await POST(request("live/analyze", { images: [{ image: JPEG, mime: "image/jpeg" }, { image: PNG, mime: "image/png" }, { image: JPEG, mime: "image/jpeg" }] }, { "x-real-ip": "parts-1" }), params("live/analyze"));
    const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
    expect(events.at(-1)).toMatchObject({ type: "complete", question: "Merge intervals" });
    const content = sent().input[0].content;
    expect(content.filter((part: { type: string }) => part.type === "input_image")).toHaveLength(3);
    expect(content[1]).toEqual({ type: "input_text", text: "Screenshot 1 of 3" });
    expect(content[4]).toEqual({ type: "input_image", image_url: `data:image/png;base64,${PNG}`, detail: "high" });
    expect(system()).toContain("SEVERAL SCREENSHOTS");
  });

  it("rejects more than eight parts before contacting the AI provider", async () => {
    const response = await POST(request("live/analyze", { images: Array(9).fill({ image: JPEG, mime: "image/jpeg" }) }, { "x-real-ip": "parts-2" }), params("live/analyze"));
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires a signed-in account, even where accounts are not configured", async () => {
    account.auth.mockResolvedValueOnce(null);
    expect((await POST(request("live/analyze", { image: JPEG, mime: "image/jpeg" }), params("live/analyze"))).status).toBe(401);
    account.supabase = null;
    expect((await POST(request("live/analyze", { image: JPEG, mime: "image/jpeg" }), params("live/analyze"))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses accounts with no live minutes left", async () => {
    account.auth.mockResolvedValueOnce(signedIn(10));
    expect((await POST(request("live/analyze", { image: JPEG, mime: "image/jpeg" }), params("live/analyze"))).status).toBe(402);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("limits analyses per account even when the client address changes", async () => {
    const same = signedIn(2, "one-account");
    account.auth.mockResolvedValue(same);
    fetchMock.mockImplementation(async () => sse({ requests_answer: false, question: "", answer: "" }));
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 9; attempt++) {
      const response = await POST(request("live/analyze", { image: JPEG, mime: "image/jpeg" }, { "x-real-ip": `10.0.0.${attempt}` }), params("live/analyze"));
      statuses.push(response.status); await response.text();
    }
    expect(statuses.slice(0, 8).every(status => status === 200)).toBe(true);
    expect(statuses[8]).toBe(429);
  });

  it("reads the screen with the backup model while GPT-6 Luna is overloaded", async () => {
    fetchMock.mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(sse({ requests_answer: true, question: "Reverse a list", answer: "```python\nxs[::-1]\n```" }));
    const response = await POST(request("live/analyze", { image: JPEG, mime: "image/jpeg" }), params("live/analyze"));
    const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
    expect(events.at(-1)).toMatchObject({ type: "complete", question: "Reverse a list" });
    expect(sent(1).model).toBe("gpt-5.6-luna");
  });

  it("leaves a screen-read model that never starts streaming in time for the fallback to answer", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementationOnce((_url, init) => new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")))))
        .mockResolvedValueOnce(sse({ requests_answer: true, question: "Reverse a list", answer: "```python\nxs[::-1]\n```" }));
      const pending = analyzeScreen({ data: JPEG, mime: "image/jpeg" }, {}, null, () => undefined, new AbortController().signal);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await pending).toEqual({ question: "Reverse a list", answer: "```python\nxs[::-1]\n```" });
      expect(sent(1).model).toBe("gpt-5.6-luna");
    } finally { vi.useRealTimers(); }
  });

  it("reports an empty result when the screen shows no task", async () => {
    fetchMock.mockResolvedValueOnce(sse({ requests_answer: false, question: "", answer: "" }));
    const response = await POST(request("live/analyze", { image: JPEG, mime: "image/jpeg" }), params("live/analyze"));
    const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
    expect(events.at(-1)).toMatchObject({ type: "complete", requests_answer: false, answer: "" });
  });
});
