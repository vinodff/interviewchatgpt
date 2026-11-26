import { test } from "node:test";
import assert from "node:assert/strict";
import { addMinutes, ConflictError, InputError, listPayments, listUsers, NotFoundError, overview, PAGE_SIZE, userDetail } from "../lib/queries.mjs";
import { fakeRest, param } from "./fake-rest.mjs";

const NOW = new Date("2026-11-26T10:00:00Z");

test("listUsers shows this month's usage and allowance, and searches safely", async () => {
  const rest = fakeRest({
    users: [{ id: "u1", email: "a@x.com", name: "Asha", plan: "starter", credit_seconds: 1200, profile: { referred_by: "u9" }, created_at: "2026-11-01T00:00:00Z" }],
    usage_buckets: [{ user_id: "u1", seconds: 330 }],
  });
  const result = await listUsers(rest, { q: "a,(x)*", page: "2" }, NOW);
  assert.equal(result.page, 2);
  assert.deepEqual(result.users[0], { id: "u1", name: "Asha", email: "a@x.com", plan: "starter", phone: "", createdAt: "2026-11-01T00:00:00Z", minutesUsed: 5.5, minuteLimit: 22, creditMinutes: 20, referralCode: "", referredBy: "u9" });
  const [users, usage] = rest.calls;
  assert.equal(param(users.params, "or"), "(email.ilike.*a x*,name.ilike.*a x*,phone.ilike.*a x*)");
  assert.equal(param(users.params, "offset"), 2 * PAGE_SIZE);
  assert.equal(param(usage.params, "month"), "eq.2026-11");
  assert.equal(param(usage.params, "user_id"), 'in.("u1")');
});

test("overview counts users, live sessions, minutes and this month's revenue", async () => {
  const rest = fakeRest({
    "users:count": params => param(params, "or") ? 3 : param(params, "created_at") ? 2 : 40,
    users: params => param(params, "select") === "created_at" ? [{ created_at: "2026-11-26T08:00:00Z" }] : param(params, "id") ? [{ id: "u1", email: "a@x.com" }] : [],
    usage_buckets: [{ seconds: 120 }, { seconds: 60 }],
    payment_orders: params => param(params, "select").startsWith("amount")
      ? [{ amount: 99, paid_at: "2026-11-03T00:00:00Z" }, { amount: 199, paid_at: "2026-10-30T00:00:00Z" }]
      : [{ id: "o1", order_id: "ord", user_id: "u1", plan_id: "pro", amount: 199, status: "PAID", created_at: "2026-11-03T00:00:00Z" }],
    "payment_orders:count": 4,
    live_sessions: [{ status: "live", metrics: { last_billed_at: NOW.getTime() - 5000 } }, { status: "live", metrics: { last_billed_at: 0 } }],
  });
  const result = await overview(rest, NOW);
  assert.deepEqual(result.users, { total: 40, today: 2, last7Days: 2, last30Days: 2, paying: 3 });
  assert.equal(result.liveNow, 1);
  assert.equal(result.minutesThisMonth, 3);
  assert.deepEqual(result.revenue, { total: 298, thisMonth: 99, paidOrders: 2, otherOrders: 4 });
  assert.equal(result.signupsByDay.length, 30);
  assert.equal(result.signupsByDay.at(-1).count, 1);
  assert.equal(result.latestPayments[0].email, "a@x.com");
});

test("userDetail rejects bad ids and reports missing users", async () => {
  await assert.rejects(userDetail(fakeRest(), "../etc"), InputError);
  await assert.rejects(userDetail(fakeRest({ users: [] }), "u1"), NotFoundError);
});

test("addMinutes always adds the full grant, even on a paid plan with no credit yet", async () => {
  const updates = [];
  const rest = fakeRest({
    users: [{ id: "u1", email: "a@x.com", plan: "pro", credit_seconds: 0 }],
    "users:update": (params, body) => { updates.push({ params, body }); return [{ id: "u1", credit_seconds: body.credit_seconds }]; },
  });
  const result = await addMinutes(rest, "u1", 10);
  assert.deepEqual(result, { id: "u1", email: "a@x.com", minutesAdded: 10, minuteLimitBefore: 62, minuteLimitAfter: 72 });
  assert.equal(updates[0].body.credit_seconds, 60 * 60 + 600);
  assert.equal(param(updates[0].params, "credit_seconds"), "eq.0");
});

test("addMinutes refuses bad amounts, and never overwrites a change made meanwhile", async () => {
  const rest = fakeRest({ users: [{ id: "u1", plan: "free", credit_seconds: null }], "users:update": [] });
  await assert.rejects(addMinutes(rest, "u1", 0), InputError);
  await assert.rejects(addMinutes(rest, "u1", 5000), InputError);
  await assert.rejects(addMinutes(rest, "u1", 5), ConflictError);
  assert.equal(param(rest.calls.at(-1).params, "credit_seconds"), "is.null");
  await assert.rejects(addMinutes(fakeRest({ users: [] }), "u1", 5), NotFoundError);
});

test("listPayments only filters by a real status word", async () => {
  await assert.rejects(listPayments(fakeRest(), { status: "PAID,x" }), InputError);
  const rest = fakeRest({ payment_orders: [] });
  await listPayments(rest, { status: "PAID" });
  assert.equal(param(rest.calls[0].params, "status"), "eq.PAID");
});
