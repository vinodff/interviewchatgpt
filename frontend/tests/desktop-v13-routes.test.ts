import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Routes added or changed for debrief, mixed-language speech and privacy, against a fake
 * Supabase and fake AI calls.
 */
const db = vi.hoisted(() => ({
  session: null as Record<string, unknown> | null,
  deleted: [] as Array<{ table: string; filters: Array<[string, unknown]> }>,
  inserted: [] as Array<Record<string, unknown>>,
  auth: vi.fn(),
}));
const coach = vi.hoisted(() => ({ sessionDebrief: vi.fn() }));

function table(name: string) {
  const filters: Array<[string, unknown]> = [];
  let deleting = false;
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: (column: string, value: unknown) => { filters.push([column, value]); return chain; },
    delete: () => { deleting = true; return chain; },
    maybeSingle: async () => ({ data: db.session }),
    insert: async (row: Record<string, unknown>) => { db.inserted.push(row); return { error: null }; },
    then: (resolve: (value: unknown) => void) => { if (deleting) db.deleted.push({ table: name, filters: [...filters] }); resolve({ error: null }); },
  };
  return chain;
}

vi.mock("../lib/server-supabase", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/server-supabase")>(),
  getServerSupabase: () => ({ from: table }),
  getAuthenticatedUser: db.auth,
}));
vi.mock("../lib/server-coach", () => coach);
import { DELETE, POST } from "../app/api/[...path]/route";

const call = (method: "POST" | "DELETE", path: string, body?: unknown, headers: Record<string, string> = {}) => (method === "POST" ? POST : DELETE)(
  new NextRequest(`https://workspace.test/api/${path}`, { method, headers: { "X-InterviewPilot": "1", "x-real-ip": `v13-${Math.random()}`, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }),
  { params: Promise.resolve({ path: path.split("/") }) },
);
const user = (minutesLeft: number | null) => ({ authId: `user-${Math.random()}`, token: "t", user: { id: "user-1", minute_limit: minutesLeft === null ? null : 10, minutes_used: minutesLeft === null ? 0 : 10 - minutesLeft } });

beforeEach(() => {
  db.session = { id: "session-1", retention: true }; db.deleted = []; db.inserted = [];
  vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "backend"); vi.stubEnv("BACKEND_INTERNAL_URL", ""); vi.stubEnv("OPENAI_API_KEY", "server-key");
  db.auth.mockResolvedValue(user(5));
  Object.values(coach).forEach(mock => mock.mockReset());
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("deleting a session", () => {
  it("deletes turns only after the session is confirmed as the caller's", async () => {
    db.session = null;
    expect((await call("DELETE", "sessions/someone-elses")).status).toBe(404);
    expect(db.deleted).toEqual([]);
    db.session = { id: "mine" };
    expect((await call("DELETE", "sessions/mine")).status).toBe(200);
    expect(db.deleted.map(item => item.table)).toEqual(["turns", "live_sessions"]);
  });
});

describe("a session the user chose not to keep", () => {
  it("accepts turns without storing them", async () => {
    db.session = { id: "session-1", retention: false };
    const response = await call("POST", "sessions/session-1/turn", { question: "Q", answer: "A" });
    expect(response.status).toBe(202);
    expect(db.inserted).toEqual([]);
    db.session = { id: "session-1", retention: true };
    expect((await call("POST", "sessions/session-1/turn", { question: "Q", answer: "A" })).status).toBe(201);
    expect(db.inserted).toHaveLength(1);
  });
});

describe("practice route", () => {
  it("is gone: the mock interview mode was removed", async () => {
    expect((await call("POST", "live/practice", { action: "questions", round: "mixed", count: 3 })).status).toBe(404);
  });
});

describe("debrief route", () => {
  it("needs answered questions and returns the debrief", async () => {
    expect((await call("POST", "live/debrief", { items: [] })).status).toBe(400);
    coach.sessionDebrief.mockResolvedValue({ summary: "Covered hashing.", topics: [], went_well: [], to_fix: [], to_prepare: [], practice: [], thank_you_email: "" });
    const response = await call("POST", "live/debrief", { title: "Interview · Acme", items: [{ question: "What is hashing?", answer: "..." }] });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ debrief: { summary: "Covered hashing." } });
  });
});
