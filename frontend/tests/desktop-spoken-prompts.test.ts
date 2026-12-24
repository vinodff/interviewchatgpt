import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateAnswer } from "@/lib/server-answer";
import { analyzeRules, analyzeScreen } from "@/lib/server-analyze";
import { sessionDebrief } from "@/lib/server-coach";
import { InterviewMemory, sanitizeInterviewContext } from "@/lib/interview-memory";
import { DEFAULT_SETUP, readSetup, setupPreferences } from "@/lib/desktop-setup";
import { ALL_REFINE_OPTIONS, refinePrompt } from "@/lib/desktop-answers";
import { speechRequestFocus } from "@/lib/speech-request";
import { openAIReply, openAIStream } from "./fixtures/openai";

const capture = vi.fn<typeof fetch>();
const reply = { requests_answer: true, question: "Question?", answer: "A spoken answer.", speaker_role: "interviewer", evidence_indices: [] };
const defaults = setupPreferences(DEFAULT_SETUP);

function request() {
  const body = JSON.parse(String(capture.mock.calls.at(-1)?.[1]?.body));
  const input = JSON.parse(typeof body.input === "string" ? body.input : body.input[0].content[0].text);
  return { instructions: body.instructions as string, input, maxTokens: body.max_output_tokens as number };
}

async function ask(question: string, preferences = defaults, memory = new InterviewMemory()) {
  await generateAnswer(question, preferences, [], [], [], undefined, undefined, memory.context(), undefined, speechRequestFocus(question));
  return request();
}

beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "test-only-placeholder");
  vi.stubGlobal("fetch", capture);
  capture.mockImplementation(async () => openAIReply(reply));
});
afterEach(() => { capture.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("spoken interview prompts at the provider boundary", () => {
  it("starts natural and respects both saved local choices and account preferences", () => {
    expect(readSetup(null).delivery).toBe("natural");
    expect(readSetup(null, { response_delivery: "structured" }).delivery).toBe("structured");
    expect(readSetup('{"delivery":"talking_points"}', { response_delivery: "natural" }).delivery).toBe("talking_points");
  });

  it.each(["concise", "balanced", "detailed"] as const)("uses adaptive %s length", async answer_style => {
    const { instructions } = await ask("What is a database index?", { ...defaults, answer_style });
    expect(instructions).toContain("Format: natural speech");
    expect(instructions).toContain("Length:");
    expect(instructions).toContain("only when it clarifies");
    expect(instructions).not.toMatch(/never fewer|\d+\s*words|exactly one short|3–5 points/i);
  });

  it.each([
    ["What is a database index?", "problem this solves"],
    ["DBMS", "Expand an acronym"],
    ["What is the difference between a stack and a queue?", "same situation"],
    ["How would you investigate a slow API?", "Speak conditionally"],
    ["Why do you want to use an index?", "problem this solves"],
    ["Tell me about yourself.", "what you do now"],
    ["Why should we hire you?", "one requirement"],
    ["Why do you want this job?", "real responsibility"],
    ["What is your biggest strength?", "specific choice or habit"],
    ["What is your biggest weakness?", "one concrete habit"],
    ["Walk me through the Shelf project.", "one user action"],
    ["Have you used Kafka in production?", "neither yes nor no"],
    ["Tell me about a time you had a conflict with a teammate.", "silent outline"],
    ["Design a URL shortener.", "one request"],
    ["Write a function to reverse a list in Python.", "key idea or important assumption"],
  ])("routes %s to its own rule", async (question, expected) => {
    const { instructions } = await ask(question);
    expect(instructions).toContain(expected);
    expect(instructions).toContain("[For you]");
    expect(instructions).not.toContain("[your strongest project]");
  });

  it("requires the specific tool and setting before claiming or denying experience", async () => {
    await generateAnswer("Have you used Kafka in production?", { ...defaults, personalization: "grounded" }, [{ text: "I built a Python service." }]);
    expect(request().instructions).toContain("BOTH the requested technology and the setting");
    expect(request().instructions).toContain("If either is missing");
  });

  it("asks privately for a missing personal detail without suggesting a generic pitch", async () => {
    const missing = await ask("Why should we hire you?");
    expect(missing.instructions).toContain("the entire answer must be");
    await generateAnswer("Why should we hire you?", { ...defaults, personalization: "grounded" }, [{ text: "I built a Python importer." }]);
    expect(request().instructions).not.toContain("the entire answer must be");
  });

  it("keeps the hint setting when the problem statement itself requests code", async () => {
    const spoken = await ask("Write a function to reverse a list.", { ...defaults, coding_help: "hint" });
    for (const instructions of [spoken.instructions, analyzeRules({ coding_help: "hint" })]) {
      expect(instructions).toContain("problem statement");
      expect(instructions).toContain("No code, syntax, pseudocode or complete solution");
    }
  });

  it("allows a full repository walkthrough even when short answers are preferred", async () => {
    const walkthrough = await ask("Give me a five-minute walkthrough of the shop-api repository.", { ...defaults, answer_style: "concise" });
    expect(walkthrough.instructions).toContain("requested repository walkthrough");
    expect(walkthrough.instructions).not.toContain("Length:");
    expect(walkthrough.maxTokens).toBeGreaterThanOrEqual(2048);
  });

  it("does not mix a meeting objection with interview prompts", async () => {
    const { instructions, input } = await ask("We are worried about cost.", { ...defaults, session_type: "meeting" });
    expect(instructions).toContain("Address the actual concern");
    expect(instructions).not.toMatch(/STAR|Length:|Format: talking points|candidate's own/);
    expect(input.preferences).not.toHaveProperty("answer_style");
  });

  it.each(["hint", "approach"] as const)("keeps %s mode free of code-first instructions", async coding_help => {
    const { instructions } = await ask("Write a function to reverse a list.", { ...defaults, coding_help });
    expect(instructions).toContain(coding_help === "hint" ? "one useful hint" : "trace a small input");
    expect(instructions).not.toMatch(/start the answer with the fenced|then give a complete solution/);
  });

  it("keeps a language switch distinct from a spoken why or rephrase", async () => {
    const memory = new InterviewMemory();
    memory.recordAnswer("code1", "Reverse a list in Python", "```python\nxs[::-1]\n```");
    const change = await ask("Now in JavaScript.", defaults, memory);
    expect(change.instructions).toContain("Preserve behavior");
    expect(change.input.interview_memory.code_artifacts[0].code).toContain("xs[::-1]");
    expect((await ask("Why?", defaults, memory)).instructions).toContain("missing cause");
    expect((await ask("Can you explain that again in simpler words?", defaults, memory)).instructions).toContain("change the wording");
  });

  it.each(ALL_REFINE_OPTIONS.map(option => [option.kind] as const))("lets %s override stale length, examples and hints", async kind => {
    const topic = "Write a function to reverse a list in Python.";
    const prompt = refinePrompt(kind, topic);
    const { instructions, input } = await ask(prompt, { ...defaults, coding_help: "hint", answer_style: "detailed" });
    expect(input.latest_speech).toBe(prompt);
    expect(input.preferences).not.toHaveProperty("coding_help");
    expect(input.preferences).not.toHaveProperty("answer_style");
    expect(instructions).toContain("selected_answer");
    expect(instructions).not.toMatch(/CODING HELP:|Length:|one small example only|give a complete solution/);
  });

  it("caps the selected suggestion, preserves truncation and never carries it forward", () => {
    const memory = new InterviewMemory();
    const context = memory.context({ id: "older", question: "What is a queue?", answer: "a".repeat(15000) });
    expect(context.selected_answer?.answer).toHaveLength(10000);
    expect(sanitizeInterviewContext(context)?.selected_answer?.complete).toBe(false);
    expect(memory.context()).not.toHaveProperty("selected_answer");
  });

  it("keeps the selected screen answer distinct from a more recent reply", async () => {
    const memory = new InterviewMemory();
    memory.recordAnswer("new", "Other topic", "Unrelated answer");
    const context = memory.context({ id: "selected", question: "The bug", answer: "First fix" });
    capture.mockResolvedValueOnce(openAIStream(reply));
    await analyzeScreen({ data: "mock", mime: "image/png" }, defaults, context, () => {}, new AbortController().signal,
      { note: "Still broken", think: { kind: "debug", question: "The bug" } });
    expect(request().input.earlier_screen_answers).toEqual([{ question: "The bug", answer: "First fix", complete: true }]);
    expect(request().instructions).toContain("Omit speculative patches");
  });

  it("keeps debrief evaluation separate from assistant suggestions", async () => {
    await sessionDebrief({ title: "Interview", company: "", role: "", session_type: "interview", items: [reply], candidate_lines: [] }, new AbortController().signal);
    expect(request().instructions).toContain("Only candidate_lines");
    expect(request().instructions).toContain("both arrays must be empty");
  });
});
