import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LIFECYCLE_ORDER, nextLifecycleEmail, SERIES_STARTED_AT, renderLifecycleEmail, unsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken, type LifecycleState } from "@/lib/lifecycle-emails";
import { queueWelcomeEmail, queueWelcomeIfNew, runDailyLifecycleEmails, sendLifecycleEmail } from "@/lib/email-sender";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 20, 4, 30);
const ago = (days: number, hours = 0) => new Date(NOW - days * DAY - hours * 3_600_000).toISOString();

describe("which email is due", () => {
  const due = (createdDaysAgo: number, state: LifecycleState = {}, triedLive = false) => nextLifecycleEmail({ createdAt: ago(createdDaysAgo), now: NOW, state, triedLive });

  it("welcomes a new account, and retries it only in the first two days", () => {
    expect(due(0)).toBe("welcome");
    expect(due(1.5)).toBe("welcome");
    expect(due(3)).toBeNull();
  });

  it("never starts the series for accounts from before it existed", () => {
    expect(due(30)).toBeNull();
    expect(due(9)).toBeNull();
    // Accounts made just before launch already got the welcome by broadcast.
    expect(nextLifecycleEmail({ createdAt: SERIES_STARTED_AT - 60_000, now: SERIES_STARTED_AT + DAY, state: {}, triedLive: false })).toBeNull();
    expect(nextLifecycleEmail({ createdAt: SERIES_STARTED_AT + 60_000, now: SERIES_STARTED_AT + DAY, state: {}, triedLive: false })).toBe("welcome");
  });

  it("nudges on day 1 only people who have not tried a live answer", () => {
    const state = { welcome: ago(1.2) };
    expect(due(1.2, state)).toBe("try_it");
    expect(due(1.2, state, true)).toBeNull();
    expect(due(0.5, { welcome: ago(0.5) })).toBeNull();
  });

  it("follows with the benefits on day 3 and the reminder on day 7, one at a time", () => {
    expect(due(3.1, { welcome: ago(3.1), try_it: ago(2) })).toBe("benefits");
    expect(due(3.1, { welcome: ago(3.1) }, true)).toBe("benefits");
    expect(due(7.2, { welcome: ago(7.2), benefits: ago(4) })).toBe("keep_ready");
    expect(due(10, { welcome: ago(10), benefits: ago(7), keep_ready: ago(3) })).toBeNull();
  });

  it("never sends two within a day, nothing after two weeks, and nothing after unsubscribing", () => {
    expect(due(3.1, { welcome: ago(3.1), try_it: ago(0, 5) })).toBeNull();
    expect(due(15, { welcome: ago(15) })).toBeNull();
    expect(due(3.1, { welcome: ago(3.1), opted_out: ago(1) })).toBeNull();
  });

  it("does not send a late nudge once the benefits email has gone", () => {
    expect(due(2, { welcome: ago(2), benefits: ago(1.1) })).toBeNull();
  });
});

describe("the emails themselves", () => {
  const unsubscribe = "https://www.interviewwin.live/api/email/unsubscribe?u=user-1&t=abc";

  it.each(LIFECYCLE_ORDER)("%s is complete: greeting, a link back, the stop link and plain text", kind => {
    const email = renderLifecycleEmail(kind, { firstName: "Priya Sharma", unsubscribe });
    expect(email.subject.length).toBeGreaterThan(10);
    expect(email.html).toContain("Hi Priya,");
    expect(email.html).toContain(unsubscribe.replace(/&/g, "&amp;"));
    expect(email.html).not.toMatch(/\{\{|\}\}|undefined|NaN/);
    expect(email.text).toContain("Hi Priya,");
    expect(email.text).toContain(unsubscribe);
    expect(email.text).toContain("Vinod");
  });

  it.each(LIFECYCLE_ORDER)("%s looks like a personal note, not a newsletter (so Gmail keeps it out of Promotions)", kind => {
    const { html, subject } = renderLifecycleEmail(kind, { firstName: "Priya", unsubscribe });
    expect(html).not.toMatch(/<img|<table|<button|background-color|utm_/i);
    expect(html.match(/<a /g)?.length ?? 0).toBeLessThanOrEqual(2);
    expect(subject).not.toMatch(/free|!|₹|%/i);
  });

  it("writes names the way a person would, and never trusts the name as HTML", () => {
    const hello = (firstName: string) => renderLifecycleEmail("welcome", { firstName, unsubscribe }).text.split("\n")[0];
    expect(hello("")).toBe("Hi there,");
    expect(hello("VINOD KONDETI")).toBe("Hi Vinod,");
    expect(hello("prasad")).toBe("Hi Prasad,");
    expect(hello("24")).toBe("Hi there,");
    expect(hello("V")).toBe("Hi there,");
    expect(hello("Lógèsh")).toBe("Hi Lógèsh,");
    const html = renderLifecycleEmail("welcome", { firstName: "<script>x</script>", unsubscribe }).html;
    expect(html).not.toContain("<script>");
    expect(html).toContain("Hi there,");
  });

  it("promises what the free plan really gives", () => {
    expect(renderLifecycleEmail("welcome", { unsubscribe }).html).toContain("2 free live minutes every month");
  });
});

describe("the unsubscribe link", () => {
  it("is signed for one account only", () => {
    const token = unsubscribeToken("user-1", "secret");
    expect(verifyUnsubscribeToken("user-1", token, "secret")).toBe(true);
    expect(verifyUnsubscribeToken("user-2", token, "secret")).toBe(false);
    expect(verifyUnsubscribeToken("user-1", token, "other")).toBe(false);
    expect(verifyUnsubscribeToken("user-1", "", "secret")).toBe(false);
    expect(unsubscribeUrl("user-1", "secret", "https://x.test")).toBe(`https://x.test/api/email/unsubscribe?u=user-1&t=${token}`);
  });
});

/** Just enough of Supabase for the sender: auth app_metadata, recent users, usage. */
function fakeDb(users: { id: string; email: string; name: string; created_at: string; used?: number; state?: LifecycleState }[]) {
  const meta = new Map(users.map(user => [user.id, { email_lifecycle: user.state || {} } as Record<string, unknown>]));
  const query = (rows: unknown[]) => {
    const chain = { select: () => chain, gte: () => chain, order: () => chain, eq: () => chain, gt: () => chain, limit: async () => ({ data: rows, error: null }) };
    return chain;
  };
  let usageFor = "";
  const db = {
    meta,
    auth: { admin: {
      getUserById: async (id: string) => ({ data: { user: meta.has(id) ? { id, app_metadata: meta.get(id) } : null }, error: meta.has(id) ? null : { message: "missing" } }),
      updateUserById: async (id: string, change: { app_metadata: Record<string, unknown> }) => { meta.set(id, { ...meta.get(id), ...change.app_metadata }); return { data: {}, error: null }; },
    } },
    from: (table: string) => {
      if (table === "users") return query(users.map(({ id, email, name, created_at }) => ({ id, email, name, created_at })));
      const chain = { select: () => chain, eq: (_: string, value: string) => { usageFor = value; return chain; }, gt: () => chain, limit: async () => ({ data: (users.find(user => user.id === usageFor)?.used || 0) > 0 ? [{ seconds: 1 }] : [], error: null }) };
      return chain;
    },
  };
  return db as unknown as SupabaseClient & { meta: typeof meta };
}

function fakeResend() {
  const calls: { body: Record<string, unknown>; headers: Record<string, string> }[] = [];
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    calls.push({ body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> });
    return new Response(JSON.stringify({ id: `email-${calls.length}` }), { status: 200 });
  }) as unknown as typeof fetch;
  return { calls, fetcher };
}

describe("sending through Resend", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it("does nothing until RESEND_API_KEY is set", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const { calls, fetcher } = fakeResend();
    const db = fakeDb([{ id: "u1", email: "a@example.com", name: "A", created_at: ago(0) }]);
    expect(await sendLifecycleEmail(db, { id: "u1", email: "a@example.com" }, "welcome", fetcher)).toBeNull();
    expect(() => queueWelcomeEmail(db, { id: "u1", email: "a@example.com" })).not.toThrow();
    expect(calls).toHaveLength(0);
  });

  it("sends from our domain as a plain note with an idempotency key, then records it", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_LINK_SECRET", "link-secret");
    const { calls, fetcher } = fakeResend();
    const db = fakeDb([{ id: "u1", email: "a@example.com", name: "Asha K", created_at: ago(0) }]);
    const result = await sendLifecycleEmail(db, { id: "u1", email: "a@example.com", name: "Asha K" }, "welcome", fetcher);
    expect(result).toEqual({ ok: true, id: "email-1" });
    expect(calls[0].headers["Idempotency-Key"]).toBe("welcome/u1");
    expect(calls[0].body.from).toBe("Vinod from InterviewWin <vinod@mail.interviewwin.live>");
    expect(calls[0].body.to).toEqual(["a@example.com"]);
    // A personal note carries no bulk-mail headers; the stop link is in the text instead.
    expect(calls[0].body.headers).toBeUndefined();
    expect(String(calls[0].body.text)).toContain(unsubscribeToken("u1", "link-secret"));
    expect(calls[0].body.subject).toBe("Welcome to InterviewWin");
    expect((db.meta.get("u1")!.email_lifecycle as LifecycleState).welcome).toBeTruthy();
  });

  it("does not record an email Resend refused", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ message: "The domain is not verified" }), { status: 403 })) as unknown as typeof fetch;
    const db = fakeDb([{ id: "u1", email: "a@example.com", name: "A", created_at: ago(0) }]);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await sendLifecycleEmail(db, { id: "u1", email: "a@example.com" }, "welcome", fetcher);
    expect(result).toMatchObject({ ok: false, retryable: false });
    expect((db.meta.get("u1")!.email_lifecycle as LifecycleState).welcome).toBeUndefined();
  });

  it("the daily job sends each account only the email due for it", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_LINK_SECRET", "link-secret");
    const { calls, fetcher } = fakeResend();
    const db = fakeDb([
      { id: "new", email: "new@example.com", name: "New", created_at: ago(0, 3) },
      { id: "idle", email: "idle@example.com", name: "Idle", created_at: ago(1, 2), state: { welcome: ago(1, 2) } },
      { id: "busy", email: "busy@example.com", name: "Busy", created_at: ago(1, 2), used: 90, state: { welcome: ago(1, 2) } },
      { id: "day3", email: "d3@example.com", name: "Three", created_at: ago(3, 1), state: { welcome: ago(3, 1) } },
      { id: "old", email: "old@example.com", name: "Old", created_at: ago(12) },
      { id: "gone", email: "gone@example.com", name: "Gone", created_at: ago(7, 1), state: { welcome: ago(7, 1), opted_out: ago(2) } },
    ]);
    const report = await runDailyLifecycleEmails(db, NOW, fetcher);
    expect(report.sent).toEqual({ welcome: 1, try_it: 1, benefits: 1 });
    expect(report.failed).toBe(0);
    const sentTo = calls.map(call => `${(call.body.to as string[])[0]}:${call.headers["Idempotency-Key"].split("/")[0]}`).sort();
    expect(sentTo).toEqual(["d3@example.com:benefits", "idle@example.com:try_it", "new@example.com:welcome"]);
  });

  it("the daily job skips cleanly without a key", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await runDailyLifecycleEmails(fakeDb([]), NOW)).skipped).toMatch(/RESEND_API_KEY/);
  });
});

describe("welcoming a new account when it first signs in", () => {
  // Supabase makes the users row itself (a trigger), so the app judges "new" by the account's age.
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const NOW_LIVE = SERIES_STARTED_AT + 3 * 60 * 60 * 1000;

  it("sends the welcome once for a fresh account, however many requests load it", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_LINK_SECRET", "link-secret");
    const { calls, fetcher } = fakeResend();
    vi.stubGlobal("fetch", fetcher);
    const db = fakeDb([{ id: "fresh", email: "fresh@example.com", name: "Fresh", created_at: new Date(NOW_LIVE - 60_000).toISOString() }]);
    const account = { id: "fresh", email: "fresh@example.com", name: "Fresh User", created_at: new Date(NOW_LIVE - 60_000).toISOString(), app_metadata: {} };
    expect(queueWelcomeIfNew(db, account, NOW_LIVE)).toBe(true);
    expect(queueWelcomeIfNew(db, account, NOW_LIVE + 1000)).toBe(false);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].headers["Idempotency-Key"]).toBe("welcome/fresh");
    expect(calls[0].body.to).toEqual(["fresh@example.com"]);
  });

  it("skips accounts that already got it, old accounts, and runs without a key", () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const db = fakeDb([]);
    const base = { email: "a@example.com", name: "A" };
    expect(queueWelcomeIfNew(db, { ...base, id: "done", created_at: new Date(NOW_LIVE - 60_000).toISOString(), app_metadata: { email_lifecycle: { welcome: new Date(NOW_LIVE).toISOString() } } }, NOW_LIVE)).toBe(false);
    expect(queueWelcomeIfNew(db, { ...base, id: "old", created_at: new Date(NOW_LIVE - 3 * DAY).toISOString(), app_metadata: {} }, NOW_LIVE)).toBe(false);
    expect(queueWelcomeIfNew(db, { ...base, id: "before-launch", created_at: new Date(SERIES_STARTED_AT - 60_000).toISOString(), app_metadata: {} }, NOW_LIVE)).toBe(false);
    vi.stubEnv("RESEND_API_KEY", "");
    expect(queueWelcomeIfNew(db, { ...base, id: "nokey", created_at: new Date(NOW_LIVE - 60_000).toISOString(), app_metadata: {} }, NOW_LIVE)).toBe(false);
  });
});
