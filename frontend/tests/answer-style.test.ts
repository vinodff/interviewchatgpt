import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerStyleRules } from "@/lib/answer-style";
import { generateAnswerWithGemini } from "@/lib/server-answer";
import { resetModelHealth } from "@/lib/gemini-models";

describe("answer style rules from the user's settings", () => {
  it("spells out the chosen tone, English level, format and length", () => {
    const rules = answerStyleRules({ answer_tone: "casual", english_level: "simple", response_delivery: "talking_points", answer_style: "detailed" });
    expect(rules).toContain("Tone: casual");
    expect(rules).toContain("English: simple");
    expect(rules).toContain("Format: talking points");
    expect(rules).toContain('begin it with "- "');
    expect(rules).toContain("200–260 words");
  });

  it.each([
    ["answer_tone", "professional", "Tone: professional"], ["answer_tone", "friendly", "Tone: friendly"], ["answer_tone", "casual", "Tone: casual"],
    ["english_level", "simple", "English: simple"], ["english_level", "everyday", "English: everyday"], ["english_level", "advanced", "English: advanced"],
    ["response_delivery", "natural", "Format: natural speech"], ["response_delivery", "talking_points", "Format: talking points"], ["response_delivery", "structured", "Format: step by step"],
    ["answer_style", "concise", "40–65 words"], ["answer_style", "balanced", "100–150 words"], ["answer_style", "detailed", "200–260 words"],
  ])("gives %s=%s its own rule", (key, value, expected) => {
    expect(answerStyleRules({ [key]: value })).toContain(expected);
  });

  it("gives every option a different rule, so each setting changes the answer", () => {
    for (const [key, values] of Object.entries({ answer_tone: ["professional", "friendly", "casual"], english_level: ["simple", "everyday", "advanced"], response_delivery: ["natural", "talking_points", "structured"], answer_style: ["concise", "balanced", "detailed"] })) {
      expect(new Set(values.map(value => answerStyleRules({ [key]: value }))).size).toBe(values.length);
    }
  });

  it("speaks naturally by default and ignores values the app does not offer", () => {
    const rules = answerStyleRules({ answer_tone: "sarcastic", response_delivery: "poem", answer_style: "x" });
    expect(rules).toContain("Format: natural speech");
    expect(rules).not.toMatch(/sarcastic|poem|Tone:|Length:/);
  });

  it("gives the same text for the same settings", () => {
    const settings = { answer_tone: "friendly", english_level: "advanced", response_delivery: "structured", answer_style: "balanced" };
    expect(answerStyleRules(settings)).toBe(answerStyleRules({ ...settings }));
  });
});

describe("answer prompt follows the settings", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const ok = { requests_answer: true, speaker_role: "unknown", question: "What is Java?", answer: "Java is a compiled, object-oriented language.", evidence_indices: [] };
  const system = () => JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).systemInstruction.parts[0].text as string;
  beforeEach(() => {
    resetModelHealth(); fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); vi.stubEnv("GEMINI_API_KEY", "test-only-placeholder");
    fetchMock.mockResolvedValue(Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(ok) }] } }] }));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("puts the chosen style in the system instruction instead of a vague 'match the tone'", async () => {
    await generateAnswerWithGemini("What is Java?", { answer_tone: "friendly", english_level: "simple", response_delivery: "structured", answer_style: "balanced" });
    expect(system()).toContain("ANSWER STYLE");
    expect(system()).toContain("Tone: friendly");
    expect(system()).toContain("Format: step by step");
    expect(system()).not.toContain("Match english_level and answer_tone");
  });

  it("lets the user's own written instructions refine the chosen style", async () => {
    await generateAnswerWithGemini("What is Java?", { response_delivery: "natural", custom_instructions: "Always answer in bullet points" });
    expect(system().indexOf("ANSWER STYLE")).toBeLessThan(system().indexOf("custom_instructions are the user's own style"));
    expect(system()).toContain("even over the ANSWER STYLE section");
  });
});
