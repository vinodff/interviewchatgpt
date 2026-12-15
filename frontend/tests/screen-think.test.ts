import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const account = vi.hoisted(() => ({ supabase: {} as unknown, auth: vi.fn(), addUsage: vi.fn() }));
vi.mock("../lib/server-supabase", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/server-supabase")>(),
  getServerSupabase: () => account.supabase,
  getAuthenticatedUser: account.auth,
}));
vi.mock("../lib/session-usage", async importOriginal => ({ ...await importOriginal<typeof import("../lib/session-usage")>(), addUsageSeconds: account.addUsage }));
import { POST } from "../app/api/[...path]/route";
import * as analyzeRoute from "../app/api/live/analyze/route";
import { analyzeScreen } from "../lib/server-analyze";
import { resetModelHealth } from "../lib/ai-models";
import { openAIStream } from "./fixtures/openai";

const fetchMock = vi.fn<typeof fetch>();
// Each request from its own address: the per-address limit is not what these tests are about.
const request = (path: string, body: unknown, extra: Record<string, string> = {}) => new NextRequest(`https://workspace.test/api/${path}`, { method: "POST", headers: { "X-InterviewPilot": "1", "x-real-ip": `think-${Math.random()}`, ...extra }, body: JSON.stringify(body) });
const params = (path: string) => ({ params: Promise.resolve({ path: path.split("/") }) });
const sse = (value: Record<string, unknown>) => openAIStream(value);
const sent = (call = 0) => JSON.parse(String(fetchMock.mock.calls[call][1]?.body));
const system = (call = 0) => sent(call).instructions as string;
const prompt = (call = 0) => JSON.parse(sent(call).input[0].content[0].text);
const events = async (response: Response) => (await response.text()).trim().split("\n").map(line => JSON.parse(line));
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)]).toString("base64");
const signedIn = () => { const id = `user-${Math.random()}`; return { authId: id, token: "t", user: { id, minute_limit: 10, minutes_used: 2 } }; };
const screen = { image: JPEG, mime: "image/jpeg" };

/** A first look that hands a bug to Think mode. */
const deferred = {
  requests_answer: true, kind: "debug", needs_deep_think: true, question: "TypeError in UserCard.tsx",
  search_terms: ["src/components/UserCard.tsx:42", "UserCard", "TypeError"], answer: "", project_notes: "Next.js app. Bug: users is undefined in UserCard.",
};
const thoughtAnswer = "**Problem:** users is undefined.\n**Where:** src/components/UserCard.tsx, line 42.\n**Why:** the fetch has not finished.\n**Fix:**\n1. Default users to [].\n**Check:** reload the page.";

beforeEach(() => {
  resetModelHealth();
  vi.clearAllMocks(); fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "browser"); vi.stubEnv("OPENAI_API_KEY", "test-only-placeholder");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  account.supabase = {}; account.auth.mockResolvedValue(signedIn()); account.addUsage.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("the first look at a screen", () => {
  it("hands a bug whose cause is not certain to Think mode, with the terms that locate its code", async () => {
    fetchMock.mockResolvedValueOnce(sse(deferred));
    const response = await POST(request("live/analyze", { ...screen, preferences: { language: "English" } }), params("live/analyze"));
    const all = await events(response);
    expect(all).toEqual([{ type: "think", question: "TypeError in UserCard.tsx", kind: "debug", search_terms: ["src/components/UserCard.tsx:42", "UserCard", "TypeError"], project_notes: "Next.js app. Bug: users is undefined in UserCard." }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sent().reasoning).toEqual({ effort: "low" });
    expect(system()).toContain("THINK DECISION");
    expect(system()).toContain("DEBUGGING A PROJECT");
    expect(system()).toContain("**Need to see:**");
    expect(Object.keys(sent().text.format.schema.properties)).toEqual(["requests_answer", "kind", "needs_deep_think", "question", "search_terms", "screen_code", "answer", "project_notes"]);
    expect(system()).toContain("NEVER INVENT CODE");
  });

  it("answers a simple bug at once, with its kind and notes", async () => {
    fetchMock.mockResolvedValueOnce(sse({ ...deferred, needs_deep_think: false, search_terms: [], answer: thoughtAnswer }));
    const all = await events(await POST(request("live/analyze", screen), params("live/analyze")));
    expect(all.at(-1)).toMatchObject({ type: "complete", answer: thoughtAnswer, kind: "debug", project_notes: deferred.project_notes });
    expect(all.at(-1)).not.toHaveProperty("thought");
  });

  it("keeps a first look's answer when it already streamed one", async () => {
    fetchMock.mockResolvedValueOnce(sse({ ...deferred, answer: "Use a default value." }));
    const all = await events(await POST(request("live/analyze", screen), params("live/analyze")));
    expect(all.map(event => event.type)).toEqual(["preview", "complete"]);
  });

  it("never uses Think mode when the user chose Fast", async () => {
    fetchMock.mockResolvedValueOnce(sse(deferred)).mockResolvedValueOnce(sse({ ...deferred, needs_deep_think: false, answer: thoughtAnswer }));
    const all = await events(await POST(request("live/analyze", { ...screen, preferences: { answer_model: "fast" } }), params("live/analyze")));
    expect(system()).toContain("SCREEN KIND");
    expect(system()).not.toContain("THINK DECISION");
    // A first look that left the answer empty anyway is not an answer: the next model answers.
    expect(all.at(-1)).toMatchObject({ type: "complete", answer: thoughtAnswer });
    expect(all.some(event => event.type === "think")).toBe(false);
  });

  it("keeps Explain, and MCQ tests on Fast, to one quick look", async () => {
    fetchMock.mockResolvedValueOnce(sse({ requests_answer: true, question: "1 question", answer: "Q1: B" }))
      .mockResolvedValueOnce(sse({ requests_answer: true, question: "Explain the code on screen", answer: "It sorts." }));
    await POST(request("live/analyze", { ...screen, preferences: { session_type: "mcq", answer_model: "fast" }, repo_map: "Repository: app", project_notes: "notes" }), params("live/analyze"));
    await POST(request("live/analyze", { ...screen, preferences: { analyze_focus: "explain" } }), params("live/analyze"));
    for (const call of [0, 1]) {
      expect(Object.keys(sent(call).text.format.schema.properties)).toEqual(["requests_answer", "question", "answer"]);
      expect(system(call)).not.toContain("THINK DECISION");
    }
    expect(prompt(0)).not.toHaveProperty("repo_map");
    expect(prompt(0)).not.toHaveProperty("project_notes");
  });

  it("answers MCQ questions at once, and hands only a hard coding problem in a test to Think mode", async () => {
    fetchMock.mockResolvedValueOnce(sse({ requests_answer: true, kind: "mcq", needs_deep_think: false, question: "2 questions", search_terms: [], screen_code: [], answer: "Q1: B — reason", project_notes: "" }))
      .mockResolvedValueOnce(sse({ requests_answer: true, kind: "coding_problem", needs_deep_think: true, question: "Minimum cost path", search_terms: [], screen_code: [], answer: "", project_notes: "" }));
    const mcq = await events(await POST(request("live/analyze", { ...screen, preferences: { session_type: "mcq" } }), params("live/analyze")));
    expect(mcq.at(-1)).toMatchObject({ type: "complete", answer: "Q1: B — reason", charged_minutes: 1 });
    expect(system(0)).toContain("MCQ TEST");
    expect(system(0)).toContain("Hidden tests:");
    expect(system(0)).not.toContain("DEBUGGING A PROJECT");
    const coding = await events(await POST(request("live/analyze", { ...screen, preferences: { session_type: "mcq" } }), params("live/analyze")));
    // Nothing is charged for the first look: the minute is used once, by Think mode's answer.
    expect(coding).toEqual([{ type: "think", question: "Minimum cost path", kind: "coding_problem", search_terms: [] }]);
    expect(account.addUsage).toHaveBeenCalledTimes(1);
  });

  it("copies the code on screen, and flags a fix that removes a line nobody saw", async () => {
    const screenCode = [{ file: "src/controllers/postController.js", code: "83| const post = await Post.create({ title, body });\n84| res.status(201).json(post);" }];
    const guessed = "**Fix:**\n1. `src/controllers/postController.js` line 83\n```diff\n- const post = await Post.create({ title, content });\n+ const post = await Post.create({ title, body, author: userId });\n```\nWhy: saves the author.";
    const grounded = guessed.replace("- const post = await Post.create({ title, content });", "- const post = await Post.create({ title, body });");
    fetchMock.mockResolvedValueOnce(sse({ ...deferred, needs_deep_think: false, screen_code: screenCode, answer: guessed }))
      .mockResolvedValueOnce(sse({ ...deferred, needs_deep_think: false, screen_code: screenCode, answer: grounded }));
    const first = (await events(await POST(request("live/analyze", screen), params("live/analyze")))).at(-1);
    expect(first).toMatchObject({ type: "complete", screen_code: screenCode, unverified: ["const post = await Post.create({ title, content });"] });
    const second = (await events(await POST(request("live/analyze", screen), params("live/analyze")))).at(-1);
    expect(second).not.toHaveProperty("unverified");
  });

  it("answers the user's note sent with the screenshots, and reads code from earlier screenshots", async () => {
    fetchMock.mockResolvedValueOnce(sse({ ...deferred, needs_deep_think: false, answer: thoughtAnswer }));
    const seen_code = [{ path: "src/routes/postRoutes.js", start: 1, end: 3, text: "1| import express from 'express';\n2| const router = express.Router();\n3| router.post('/', createPost);" }];
    await POST(request("live/analyze", { ...screen, note: "Create post gives 500, why?", seen_code }), params("live/analyze"));
    expect(prompt()).toMatchObject({ user_note: "Create post gives 500, why?", earlier_screen_code: [{ file: "src/routes/postRoutes.js", lines: "1-3" }] });
    expect(system()).toContain("USER NOTE");
    expect(system()).toContain("EARLIER SCREENS");
    for (const body of [{ note: 5 }, { seen_code: "x" }]) expect((await POST(request("live/analyze", { ...screen, ...body }), params("live/analyze"))).status).toBe(400);
  });

  it("tells a coding problem how to read input and pass hidden tests", async () => {
    fetchMock.mockResolvedValueOnce(sse({ ...deferred, kind: "coding_problem", needs_deep_think: false, search_terms: [], answer: "```python\nprint(1)\n```\nHidden tests: O(n)." }));
    await POST(request("live/analyze", screen), params("live/analyze"));
    expect(system()).toContain("Input Format");
    expect(system()).toContain("64-bit integers");
    // A function stub fed from stdin gets the whole file, with the main that prints, and every sample is checked.
    expect(system()).toContain("give the COMPLETE file, never only the function");
    expect(system()).toContain("OUTPUT_PATH");
    expect(system()).toContain("which end does not matter");
    expect(system()).toContain("on EVERY example and sample input");
    expect(system()).toContain("FAILING TESTS");
  });

  it("shows its earlier answers, so code that failed its tests is not given again unchanged", async () => {
    fetchMock.mockResolvedValueOnce(sse({ ...deferred, kind: "coding_problem", needs_deep_think: true, search_terms: [], answer: "" }));
    const interview_context = { version: 1, recent_exchanges: [{ id: "g1", question: "minMoves", answer: "```python\ndef minMoves(arr):\n    return 0\n```" }], earlier_topics: [] };
    const all = await events(await POST(request("live/analyze", { ...screen, interview_context }), params("live/analyze")));
    expect(all[0]).toMatchObject({ type: "think", kind: "coding_problem" });
    expect(prompt()).toMatchObject({ earlier_screen_answers: [{ question: "minMoves" }] });
    expect(system()).toContain("EARLIER ANSWERS");
    expect(system()).toContain("test results on screen show failures");
  });

  it("sends the opened repository's map, the project notes and the last answers along", async () => {
    fetchMock.mockResolvedValueOnce(sse({ ...deferred, needs_deep_think: false, answer: thoughtAnswer }));
    const interview_context = { version: 1, recent_exchanges: [{ id: "g1", question: "TypeError in UserCard.tsx", answer: "**Need to see:**\n1. Open src/lib/api.ts" }], earlier_topics: [] };
    await POST(request("live/analyze", { ...screen, repo_map: "Repository: shop\nFiles by folder:\nsrc/lib/ api.ts", project_notes: "Bug: users undefined", interview_context }), params("live/analyze"));
    expect(prompt()).toMatchObject({ repo_map: "Repository: shop\nFiles by folder:\nsrc/lib/ api.ts", project_notes: "Bug: users undefined", earlier_screen_answers: [{ question: "TypeError in UserCard.tsx" }] });
    expect(system()).toContain("REPOSITORY:");
  });
});

describe("Think mode", () => {
  const code = [{ path: "src/components/UserCard.tsx", start: 22, end: 72, text: "42| return users.map(user => <li>{user.name}</li>);" }];

  it("reasons at length with the repository's code, and marks the answer as thought", async () => {
    fetchMock.mockResolvedValueOnce(sse({ requests_answer: true, kind: "debug", question: "TypeError in UserCard.tsx", answer: thoughtAnswer, project_notes: "Bug fixed in UserCard." }));
    const all = await events(await POST(request("live/analyze", { ...screen, think: { question: "TypeError in UserCard.tsx", kind: "debug" }, repo_code: code, repo_map: "Repository: shop" }), params("live/analyze")));
    expect(all.at(-1)).toMatchObject({ type: "complete", answer: thoughtAnswer, kind: "debug", thought: true, project_notes: "Bug fixed in UserCard." });
    expect(sent().reasoning).toEqual({ effort: "medium" });
    expect(sent().max_output_tokens).toBe(16000);
    expect(system()).toContain("THINK MODE");
    expect(system()).toContain("REPOSITORY:");
    expect(prompt()).toMatchObject({ first_look: { kind: "debug", question: "TypeError in UserCard.tsx" }, repo_code: [{ file: "src/components/UserCard.tsx", lines: "22-72", code: code[0].text }] });
    expect(Object.keys(sent().text.format.schema.properties)).not.toContain("needs_deep_think");
  });

  it("thinks through a hard coding problem with its own rule", async () => {
    fetchMock.mockResolvedValueOnce(sse({ requests_answer: true, kind: "coding_problem", question: "Word ladder", answer: "```python\nbfs()\n```", project_notes: "" }));
    const all = await events(await POST(request("live/analyze", { ...screen, think: { question: "Word ladder", kind: "coding_problem" } }), params("live/analyze")));
    expect(all.at(-1)).toMatchObject({ type: "complete", kind: "coding_problem", thought: true });
    expect(system()).toContain("HARD PROBLEM");
    expect(system()).not.toContain("REPOSITORY:");
  });

  it("rejects a malformed Think request or repository code before the AI provider", async () => {
    for (const body of [{ think: { kind: "everything" } }, { think: "yes" }, { repo_code: "src" }, { repo_code: [{ path: "a.ts", start: 0, end: 4, text: "x" }] }, { repo_code: [{ path: "a.ts", start: 5, end: 4, text: "x" }] }]) {
      expect((await POST(request("live/analyze", { ...screen, ...body }), params("live/analyze"))).status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("limits Think mode to four answers a minute per account", async () => {
    fetchMock.mockImplementation(async () => sse({ requests_answer: true, kind: "debug", question: "Bug", answer: thoughtAnswer, project_notes: "" }));
    const statuses: number[] = [];
    for (let at = 0; at < 5; at++) statuses.push((await POST(request("live/analyze", { ...screen, think: { question: "Bug", kind: "debug" } }), params("live/analyze"))).status);
    expect(statuses).toEqual([200, 200, 200, 200, 429]);
  });

  it("has its own route with a longer time limit than the shared API routes", async () => {
    expect(analyzeRoute.maxDuration).toBe(150);
    fetchMock.mockResolvedValueOnce(sse({ requests_answer: true, kind: "question", question: "What is shown", answer: "A chart." }));
    const response = await analyzeRoute.POST(request("live/analyze", screen));
    expect((await events(response)).at(-1)).toMatchObject({ type: "complete", answer: "A chart." });
  });

  it("answers from the screens alone when called without a repository", async () => {
    fetchMock.mockResolvedValueOnce(sse({ requests_answer: true, kind: "debug", question: "Bug", answer: thoughtAnswer, project_notes: "" }));
    const reply = await analyzeScreen({ data: JPEG, mime: "image/jpeg" }, {}, null, () => undefined, new AbortController().signal, { think: { question: "Bug", kind: "debug" } });
    expect(reply).toMatchObject({ answer: thoughtAnswer, kind: "debug", thought: true });
    expect(prompt()).not.toHaveProperty("repo_code");
    expect(system()).not.toContain("REPOSITORY:");
  });
});
