import { allowanceFor, cleanSearch, isLiveNow, monthKey, PLAN_LIMITS, round2, signupsByDay, startOfUtcDay, sumAmounts, validGrant, MAX_GRANT_MINUTES } from "./stats.mjs";

/** Everything the panel reads or changes. Each function takes the REST client, so tests can pass a fake. */
export const PAGE_SIZE = 50;
const DAY_MS = 24 * 60 * 60 * 1000;
const USER_FIELDS = "id,email,name,plan,phone,credit_seconds,profile,created_at";
const SESSION_FIELDS = "id,user_id,title,status,audio_mode,created_at,ended_at,billed_seconds,metrics";
const ORDER_FIELDS = "id,order_id,user_id,plan_id,amount,currency,status,minutes_granted,payment_method,created_at,paid_at";
const ID = /^[\w-]{1,64}$/;

export class InputError extends Error { status = 400; }
export class NotFoundError extends Error { status = 404; }
export class ConflictError extends Error { status = 409; }

const pageOf = value => Math.max(0, Math.min(10_000, Math.floor(Number(value) || 0)));
const paging = page => [["limit", PAGE_SIZE], ["offset", page * PAGE_SIZE]];
const minutes = seconds => round2((Number(seconds) || 0) / 60);
const quotedIn = ids => `in.(${ids.map(id => `"${id}"`).join(",")})`;

function requireId(id) {
  if (typeof id !== "string" || !ID.test(id)) throw new InputError("That is not a valid user id.");
  return id;
}

async function emailsById(rest, ids) {
  const unique = [...new Set(ids.filter(id => typeof id === "string" && ID.test(id)))];
  if (!unique.length) return new Map();
  const { rows } = await rest.select("users", [["select", "id,email"], ["id", quotedIn(unique)]]);
  return new Map(rows.map(row => [row.id, row.email]));
}

function userSummary(row, usedSeconds) {
  const plan = PLAN_LIMITS[row.plan] !== undefined ? row.plan : "free";
  const profile = row.profile && typeof row.profile === "object" ? row.profile : {};
  return {
    id: row.id, name: row.name || "", email: row.email || "", plan, phone: row.phone || "",
    createdAt: row.created_at || null,
    minutesUsed: minutes(usedSeconds),
    minuteLimit: round2(allowanceFor(plan, row.credit_seconds)),
    creditMinutes: minutes(row.credit_seconds),
    referralCode: typeof profile.referral_code === "string" ? profile.referral_code : "",
    referredBy: typeof profile.referred_by === "string" ? profile.referred_by : "",
  };
}

function sessionSummary(row, email, now) {
  return {
    id: row.id, userId: row.user_id, email: email || "", title: row.title || "Untitled", status: row.status,
    liveNow: isLiveNow(row, now), minutes: minutes(row.billed_seconds),
    createdAt: row.created_at || null, endedAt: row.ended_at || null,
  };
}

function orderSummary(row, email) {
  return {
    id: row.id, orderId: row.order_id, userId: row.user_id, email: email || "", plan: row.plan_id,
    amount: Number(row.amount) || 0, currency: row.currency || "INR", status: row.status,
    minutesGranted: Number(row.minutes_granted) || 0, method: row.payment_method || "",
    createdAt: row.created_at || null, paidAt: row.paid_at || null,
  };
}

export async function overview(rest, now = new Date()) {
  const today = startOfUtcDay(now);
  const since = days => new Date(today.getTime() - days * DAY_MS).toISOString();
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const [total, signupsToday, signups7, signups30, paidUsers, recent, usage, paid, unpaid, live, latestUsers, latestOrders] = await Promise.all([
    rest.count("users", []),
    rest.count("users", [["created_at", `gte.${today.toISOString()}`]]),
    rest.count("users", [["created_at", `gte.${since(6)}`]]),
    rest.count("users", [["created_at", `gte.${since(29)}`]]),
    rest.count("users", [["or", "(plan.neq.free,credit_seconds.gt.0)"]]),
    rest.select("users", [["select", "created_at"], ["created_at", `gte.${since(29)}`], ["limit", 20_000]]),
    rest.select("usage_buckets", [["select", "seconds"], ["month", `eq.${monthKey(now)}`], ["limit", 100_000]]),
    rest.select("payment_orders", [["select", "amount,created_at,paid_at"], ["status", "eq.PAID"], ["limit", 100_000]]),
    rest.count("payment_orders", [["status", "neq.PAID"]]),
    rest.select("live_sessions", [["select", "id,status,metrics"], ["status", "eq.live"], ["limit", 1000]]),
    rest.select("users", [["select", USER_FIELDS], ["order", "created_at.desc"], ["limit", 6]]),
    rest.select("payment_orders", [["select", ORDER_FIELDS], ["status", "eq.PAID"], ["order", "created_at.desc"], ["limit", 6]]),
  ]);
  const paidThisMonth = paid.rows.filter(order => Date.parse(order.paid_at || order.created_at) >= monthStart);
  const emails = await emailsById(rest, latestOrders.rows.map(order => order.user_id));
  return {
    generatedAt: now.toISOString(),
    users: { total, today: signupsToday, last7Days: signups7, last30Days: signups30, paying: paidUsers },
    liveNow: live.rows.filter(session => isLiveNow(session, now)).length,
    minutesThisMonth: minutes(usage.rows.reduce((sum, row) => sum + (Number(row.seconds) || 0), 0)),
    revenue: { total: sumAmounts(paid.rows), thisMonth: sumAmounts(paidThisMonth), paidOrders: paid.rows.length, otherOrders: unpaid },
    signupsByDay: signupsByDay(recent.rows.map(row => row.created_at), now, 30),
    latestUsers: latestUsers.rows.map(row => userSummary(row, 0)),
    latestPayments: latestOrders.rows.map(row => orderSummary(row, emails.get(row.user_id))),
  };
}

export async function listUsers(rest, { q = "", page = 0 } = {}, now = new Date()) {
  const current = pageOf(page);
  const search = cleanSearch(q);
  const params = [["select", USER_FIELDS], ["order", "created_at.desc"], ...paging(current)];
  if (search) params.push(["or", `(email.ilike.*${search}*,name.ilike.*${search}*,phone.ilike.*${search}*)`]);
  const { rows, total } = await rest.select("users", params, { count: true });
  const ids = rows.map(row => row.id).filter(id => ID.test(id));
  const usage = ids.length
    ? (await rest.select("usage_buckets", [["select", "user_id,seconds"], ["month", `eq.${monthKey(now)}`], ["user_id", quotedIn(ids)]])).rows
    : [];
  const used = new Map(usage.map(row => [row.user_id, row.seconds]));
  return { page: current, pageSize: PAGE_SIZE, total: total ?? rows.length, users: rows.map(row => userSummary(row, used.get(row.id))) };
}

export async function userDetail(rest, id, now = new Date()) {
  requireId(id);
  const { rows: [row] } = await rest.select("users", [["select", USER_FIELDS], ["id", `eq.${id}`]]);
  if (!row) throw new NotFoundError("No user with that id.");
  const [sessions, orders, usage, referredCount] = await Promise.all([
    rest.select("live_sessions", [["select", SESSION_FIELDS], ["user_id", `eq.${id}`], ["order", "created_at.desc"], ["limit", 25]]),
    rest.select("payment_orders", [["select", ORDER_FIELDS], ["user_id", `eq.${id}`], ["order", "created_at.desc"], ["limit", 25]]),
    rest.select("usage_buckets", [["select", "month,seconds"], ["user_id", `eq.${id}`], ["order", "month.desc"], ["limit", 12]]),
    rest.count("users", [["profile->>referred_by", `eq.${id}`]]),
  ]);
  const usedNow = usage.rows.find(bucket => bucket.month === monthKey(now))?.seconds;
  const user = userSummary(row, usedNow);
  const referrer = user.referredBy ? (await emailsById(rest, [user.referredBy])).get(user.referredBy) || "" : "";
  return {
    user: { ...user, referredByEmail: referrer, referredCount },
    usage: usage.rows.map(bucket => ({ month: bucket.month, minutes: minutes(bucket.seconds) })),
    sessions: sessions.rows.map(session => sessionSummary(session, user.email, now)),
    payments: orders.rows.map(order => orderSummary(order, user.email)),
  };
}

export async function listSessions(rest, { page = 0 } = {}, now = new Date()) {
  const current = pageOf(page);
  const { rows, total } = await rest.select("live_sessions", [["select", SESSION_FIELDS], ["order", "created_at.desc"], ...paging(current)], { count: true });
  const emails = await emailsById(rest, rows.map(row => row.user_id));
  return { page: current, pageSize: PAGE_SIZE, total: total ?? rows.length, sessions: rows.map(row => sessionSummary(row, emails.get(row.user_id), now)) };
}

export async function listPayments(rest, { page = 0, status = "" } = {}) {
  const current = pageOf(page);
  const params = [["select", ORDER_FIELDS], ["order", "created_at.desc"], ...paging(current)];
  if (status) {
    if (!/^[A-Z_]{2,24}$/.test(status)) throw new InputError("Unknown payment status.");
    params.push(["status", `eq.${status}`]);
  }
  const { rows, total } = await rest.select("payment_orders", params, { count: true });
  const emails = await emailsById(rest, rows.map(row => row.user_id));
  return { page: current, pageSize: PAGE_SIZE, total: total ?? rows.length, payments: rows.map(row => orderSummary(row, emails.get(row.user_id))) };
}

/**
 * Give a user extra minutes. The allowance is free + max(plan, credit), so credit is topped up from
 * whichever is larger: the grant always adds exactly `grant` minutes. The update only applies if
 * credit_seconds is unchanged since it was read, so two edits cannot overwrite each other.
 */
export async function addMinutes(rest, id, value) {
  requireId(id);
  const grant = validGrant(value);
  if (!grant) throw new InputError(`Enter whole minutes from 1 to ${MAX_GRANT_MINUTES}.`);
  const { rows: [row] } = await rest.select("users", [["select", "id,email,plan,credit_seconds"], ["id", `eq.${id}`]]);
  if (!row) throw new NotFoundError("No user with that id.");
  const before = Number(row.credit_seconds) || 0;
  const planSeconds = row.plan !== "free" && PLAN_LIMITS[row.plan] ? PLAN_LIMITS[row.plan] * 60 : 0;
  const after = Math.max(before, planSeconds) + grant * 60;
  const unchanged = row.credit_seconds === null || row.credit_seconds === undefined ? "is.null" : `eq.${row.credit_seconds}`;
  const { rows } = await rest.update("users", [["id", `eq.${id}`], ["credit_seconds", unchanged], ["select", "id,credit_seconds"]], { credit_seconds: after });
  if (!rows.length) throw new ConflictError("This user's minutes changed while you were looking. Refresh and try again.");
  return {
    id, email: row.email, minutesAdded: grant,
    minuteLimitBefore: round2(allowanceFor(row.plan, before)),
    minuteLimitAfter: round2(allowanceFor(row.plan, after)),
  };
}
