import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateAnswer } from "@/lib/server-answer";
import { InterviewMemory } from "@/lib/interview-memory";
import { openAIReply as reply } from "./fixtures/openai";

const fetchMock = vi.fn();
const ok = { requests_answer: true, speaker_role: "unknown", question: "What is Java?", answer: "Java is a compiled, object-oriented language.", evidence_indices: [] };
const sent = (call = 0) => JSON.parse(String(fetchMock.mock.calls[call][1]?.body));
const input = (call = 0) => JSON.parse(sent(call).input);

beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal("fetch", fetchMock); vi.stubEnv("OPENAI_API_KEY", "test-only-placeholder"); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("answer prompt stays small", () => {
  it("sends only answer-relevant preferences and caps a long job description", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("What is Java?", { role: "SWE", answer_style: "concise", reading_wpm: 130, answer_font: "serif", answer_theme: "easy", answer_text_size: 18, reading_mode: "auto", job_description: "x".repeat(12000) });
    const preferences = input().preferences;
    expect(preferences).toMatchObject({ role: "SWE", answer_style: "concise" });
    for (const key of ["reading_wpm", "answer_font", "answer_theme", "answer_text_size", "reading_mode"]) expect(preferences).not.toHaveProperty(key);
    expect(preferences.job_description.length).toBeLessThanOrEqual(1500);
  });
  it("leaves old code out of a fresh unrelated question but keeps it for follow-ups about that code", async () => {
    const memory = new InterviewMemory();
    memory.recordAnswer("a", "Implement reversal in Python", "```python\ndef reverse(xs):\n    return xs[::-1]\n```");
    fetchMock.mockResolvedValueOnce(reply(ok)).mockResolvedValueOnce(reply({ ...ok, question: "Explain that code" }));
    await generateAnswer("What is Java?", {}, [], [], [], undefined, undefined, memory.context());
    expect(input(0).interview_memory.code_artifacts).toEqual([]);
    await generateAnswer("Explain that code", {}, [], [], [], undefined, undefined, memory.context());
    expect(input(1).interview_memory.code_artifacts[0].code).toContain("xs[::-1]");
  });
  it("tells the model which questions were already answered", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("Python", {}, [], [], [], undefined, undefined, null, undefined, undefined, { alreadyAnswered: ["What is Python?"] });
    expect(input().already_answered).toEqual(["What is Python?"]);
    expect(sent().instructions).toContain("already_answered");
    expect(sent().instructions).not.toContain("revisiting a prior topic");
  });
  it("keeps the system instruction identical across questions so the provider can cache it", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok)).mockResolvedValueOnce(reply({ ...ok, question: "What is Go?" }));
    await generateAnswer("What is Java?", { role: "SWE" });
    await generateAnswer("What is Go?", { role: "SWE" }, [], [], [], undefined, undefined, null, undefined, undefined, { alreadyAnswered: ["What is Java?"] });
    expect(sent(0).instructions).toBe(sent(1).instructions);
  });
});

describe("answer generation settings", () => {
  it("streams the answer before speaker metadata so the first words arrive sooner", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("What is Java?");
    const order = Object.keys(sent().text.format.schema.properties);
    expect(order.indexOf("answer")).toBeLessThan(order.indexOf("speaker_role"));
    expect(order.indexOf("question")).toBeLessThan(order.indexOf("answer"));
  });
  it("sizes output to the chosen answer length", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok)).mockResolvedValueOnce(reply(ok));
    await generateAnswer("What is Java?", { answer_style: "concise" });
    await generateAnswer("What is Java?", { answer_style: "detailed" });
    expect(sent(0).max_output_tokens).toBeLessThan(sent(1).max_output_tokens);
  });
  it("asks GPT-6 Luna for a strict JSON answer without reasoning, stored nowhere", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("What is Java?");
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://api.openai.com/v1/responses");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer test-only-placeholder");
    expect(sent()).toMatchObject({ model: "gpt-6-luna", store: false, stream: false, reasoning: { effort: "none" }, text: { format: { type: "json_schema", strict: true } } });
    // GPT-6 Luna rejects sampling settings.
    expect(sent()).not.toHaveProperty("temperature");
  });
  it("lets the Smart setting reason, with room for its reasoning tokens", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok)).mockResolvedValueOnce(reply(ok));
    await generateAnswer("What is Java?", { answer_style: "concise" });
    await generateAnswer("What is Java?", { answer_style: "concise", answer_model: "smart" });
    expect(sent(1).reasoning).toEqual({ effort: "low" });
    expect(sent(1).max_output_tokens).toBeGreaterThan(sent(0).max_output_tokens);
  });
  it("introduces the key idea before tagged code and keeps lines readable", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("Write a function to reverse a list in Python.");
    const system: string = sent().instructions;
    expect(system).toMatch(/key idea.*fenced code block/i);
    expect(system).toMatch(/60 characters/);
  });
});
