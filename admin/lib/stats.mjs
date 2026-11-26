/**
 * Pure calculations for the admin panel. Minute allowances mirror frontend/lib/supabase-server.ts
 * (PLAN_LIMITS and allowanceFor); test/stats.test.mjs fails if the two drift apart.
 */
export const PLAN_LIMITS = { free: 2, starter: 20, pro: 60, value: 150 };
export const PLAN_NAMES = Object.keys(PLAN_LIMITS);
/** A session counts as live while its heartbeat (metrics.last_billed_at) is this recent. */
export const LIVE_WINDOW_MS = 2 * 60 * 1000;
export const MAX_GRANT_MINUTES = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-11" — usage_buckets are keyed by the UTC month, as the website bills them. */
export function monthKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function dayKey(date) {
  return date.toISOString().slice(0, 10);
}

export function startOfUtcDay(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** Minutes a user may use this month: the free minutes plus the larger of plan and purchased credit. */
export function allowanceFor(plan, creditSeconds = 0) {
  const planAllowance = plan !== "free" && PLAN_LIMITS[plan] ? PLAN_LIMITS[plan] : 0;
  return PLAN_LIMITS.free + Math.max(planAllowance, (Number(creditSeconds) || 0) / 60);
}

export const round2 = value => Math.round(value * 100) / 100;

/** New sign-ups per UTC day for the last `days` days, oldest first, including empty days. */
export function signupsByDay(createdAts, now, days = 30) {
  const today = startOfUtcDay(now).getTime();
  const counts = new Map();
  for (let offset = days - 1; offset >= 0; offset--) counts.set(dayKey(new Date(today - offset * DAY_MS)), 0);
  for (const value of createdAts) {
    const time = Date.parse(value);
    if (!Number.isFinite(time)) continue;
    const key = dayKey(new Date(time));
    if (counts.has(key)) counts.set(key, counts.get(key) + 1);
  }
  return [...counts].map(([day, count]) => ({ day, count }));
}

export function sumAmounts(orders) {
  return round2(orders.reduce((total, order) => total + (Number(order.amount) || 0), 0));
}

export function isLiveNow(session, now) {
  if (session.status !== "live") return false;
  const last = Number(session.metrics?.last_billed_at);
  return Number.isFinite(last) && now.getTime() - last <= LIVE_WINDOW_MS;
}

/** A user's search text, made safe for a PostgREST or=() filter: no commas, brackets or wildcards. */
export function cleanSearch(text) {
  return String(text || "").replace(/[^\p{L}\p{N}@._+\- ]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

/** Whole minutes from 1 to MAX_GRANT_MINUTES, or null. */
export function validGrant(value) {
  const minutes = Number(value);
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= MAX_GRANT_MINUTES ? minutes : null;
}
