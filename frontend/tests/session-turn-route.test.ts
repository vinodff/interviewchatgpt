import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const db = vi.hoisted(() => ({ inserted: [] as Array<Record<string, unknown>>, auth: vi.fn() }));
vi.mock("../lib/server-supabase", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/server-supabase")>(),
  getServerSupabase: () => ({
    from: (table: string) => table === "live_sessions"
      ? { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "session-1" } }) }) }) }) }
      : { insert: async (row: Record<string, unknown>) => { db.inserted.push(row); return { error: null }; } },
  }),
  getAuthenticatedUser: db.auth,
}));
import { POST } from "../app/api/[...path]/route";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const saveTurn = (body: Record<string, unknown>) => POST(
  new NextRequest("https://workspace.test/api/sessions/session-1/turn", { method: "POST", headers: { "X-InterviewPilot": "1" }, body: JSON.stringify(body) }),
  { params: Promise.resolve({ path: ["sessions", "session-1", "turn"] }) },
);

beforeEach(() => {
  db.inserted = [];
  vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "backend"); vi.stubEnv("BACKEND_INTERNAL_URL", "");
  db.auth.mockResolvedValue({ authId: "user-1", token: "t", user: { id: "user-1" } });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("saving a live interview turn", () => {
  it("gives every turn its own id, because the browser's per-session labels repeat across sessions", async () => {
    // Each session numbers its answers gen_1, gen_2…: a second session reused them and every save failed.
    expect((await saveTurn({ id: "gen_3", question: "What is a list?", answer: "An ordered collection." })).status).toBe(201);
    expect((await saveTurn({ id: "gen_3", question: "What is a set?", answer: "An unordered collection." })).status).toBe(201);
    const [first, second] = db.inserted.map(row => row.id);
    expect(first).toMatch(UUID); expect(second).toMatch(UUID); expect(first).not.toBe(second);
  });

  it("keeps an id the browser already made unique", async () => {
    const id = "5f2b8f3e-9c1d-4b7a-8e2f-1a2b3c4d5e6f";
    await saveTurn({ id, question: "What is a list?", answer: "An ordered collection." });
    expect(db.inserted[0]).toMatchObject({ id, session_id: "session-1", question: "What is a list?" });
  });
});
