import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/** MCQ tests have no timer: each answered screenshot uses one minute, charged by the server. */
const account = vi.hoisted(() => ({ supabase: { tag: "db" } as unknown, auth: vi.fn(), addUsage: vi.fn() }));
vi.mock("../lib/server-supabase", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/server-supabase")>(),
  getServerSupabase: () => account.supabase,
  getAuthenticatedUser: account.auth,
}));
vi.mock("../lib/session-usage", async importOriginal => ({ ...await importOriginal<typeof import("../lib/session-usage")>(), addUsageSeconds: account.addUsage }));
import { POST } from "../app/api/[...path]/route";
import { resetModelHealth } from "../lib/ai-models";
import { isScreenOnly, knowledgeSourcesOf, readSetup, setupPreferences, DEFAULT_SETUP } from "../lib/desktop-setup";
import { sessionEndNotice } from "../lib/desktop-answers";
import { openAIStream } from "./fixtures/openai";

const fetchMock = vi.fn<typeof fetch>();
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)]).toString("base64");
const shot = { image: JPEG, mime: "image/jpeg" };
const request = (body: unknown) => new NextRequest("https://workspace.test/api/live/analyze", { method: "POST", headers: { "X-InterviewPilot": "1", "x-real-ip": `mcq-${Math.random()}` }, body: JSON.stringify(body) });
const params = { params: Promise.resolve({ path: ["live", "analyze"] }) };
const signedIn = (minutesUsed: number, limit: number | null = 10) => ({ authId: `a-${Math.random()}`, token: "t", user: { id: "user-1", email: "v@example.com", minute_limit: limit, minutes_used: minutesUsed } });
const events = async (response: Response) => (await response.text()).trim().split("\n").map(line => JSON.parse(line));
const answered = { requests_answer: true, question: "2 questions", answer: "Q1: B) O(log n) — halves the range each step.\nQ2: A, C — both are stable sorts." };

beforeEach(() => {
  resetModelHealth(); vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock); vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "browser"); vi.stubEnv("OPENAI_API_KEY", "test-only-placeholder");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  account.addUsage.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("MCQ screenshots use one minute each", () => {
  it("charges one minute per screenshot once answered, and sends the new minutes back", async () => {
    account.auth.mockResolvedValue(signedIn(2));
    fetchMock.mockResolvedValueOnce(openAIStream(answered));
    const response = await POST(request({ images: [shot, shot, shot], preferences: { session_type: "mcq" } }), params);
    const complete = (await events(response)).at(-1);
    expect(complete).toMatchObject({ type: "complete", charged_minutes: 3, user: { minutes_used: 5, credit_minutes_remaining: 5 } });
    expect(account.addUsage).toHaveBeenCalledWith(account.supabase, "user-1", 180);
    // The AI is told how to answer an MCQ test.
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).instructions).toContain("MCQ TEST");
  });

  it("charges nothing when the screen has no question", async () => {
    account.auth.mockResolvedValue(signedIn(2));
    fetchMock.mockResolvedValueOnce(openAIStream({ requests_answer: false, question: "", answer: "" }));
    const complete = (await events(await POST(request({ ...shot, preferences: { session_type: "mcq" } }), params))).at(-1);
    expect(complete.charged_minutes).toBeUndefined();
    expect(account.addUsage).not.toHaveBeenCalled();
  });

  it("refuses before calling the AI when there are fewer minutes left than screenshots", async () => {
    account.auth.mockResolvedValue(signedIn(8.5));
    const response = await POST(request({ images: [shot, shot], preferences: { session_type: "mcq" } }), params);
    expect(response.status).toBe(402);
    expect((await response.json()).detail).toBe("This needs 2 minutes (one per screenshot) and you have 1 left. Add minutes to keep going.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not charge Analyze in an interview, which is billed by time", async () => {
    account.auth.mockResolvedValue(signedIn(2));
    fetchMock.mockResolvedValueOnce(openAIStream(answered));
    const complete = (await events(await POST(request({ ...shot, preferences: { session_type: "interview" } }), params))).at(-1);
    expect(complete.user).toBeUndefined();
    expect(account.addUsage).not.toHaveBeenCalled();
  });

  it("never blocks an unlimited plan", async () => {
    account.auth.mockResolvedValue(signedIn(500, null));
    fetchMock.mockResolvedValueOnce(openAIStream(answered));
    const complete = (await events(await POST(request({ images: Array(8).fill(shot), preferences: { session_type: "mcq" } }), params))).at(-1);
    expect(complete).toMatchObject({ type: "complete", charged_minutes: 8 });
    expect(account.addUsage).toHaveBeenCalledWith(account.supabase, "user-1", 480);
  });
});

describe("an MCQ session's setup", () => {
  it("reads the screen only: no resume or documents, no values", () => {
    const setup = { ...readSetup(null), sessionType: "mcq" as const, resumeId: "r1", docIds: ["d1"], companyValues: "Ownership" };
    expect(isScreenOnly(setup)).toBe(true);
    expect(isScreenOnly(DEFAULT_SETUP)).toBe(false);
    expect(knowledgeSourcesOf(setup)).toEqual([]);
    expect(setupPreferences(setup)).toMatchObject({ session_type: "mcq", personalization: "technical" });
    expect(setupPreferences(setup).company_values).toBeUndefined();
  });

  it("ends with a notice about minutes per screenshot, not session time", () => {
    expect(sessionEndNotice("", { seconds: 1200, answers: 4 }, true)).toBe("MCQ test ended · 4 answers. Each answered screenshot used 1 minute.");
    expect(sessionEndNotice("", { seconds: 1200, answers: 4 })).toContain("20 min");
  });
});
