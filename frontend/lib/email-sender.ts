import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supportEmail } from "./site-content";
import { SITE_URL } from "./seo";
import { nextLifecycleEmail, renderLifecycleEmail, unsubscribeUrl, type LifecycleKind, type LifecycleState } from "./lifecycle-emails";

/**
 * Sends the welcome email and the follow-up series through Resend's API (https://resend.com).
 *
 * Server env vars (Vercel → Project → Settings → Environment Variables):
 *   RESEND_API_KEY   a sending-only key for mail.interviewwin.live. Without it nothing is sent and
 *                    sign-up works exactly as before.
 *   EMAIL_FROM       optional, defaults to "Vinod from InterviewWin <vinod@mail.interviewwin.live>".
 *   EMAIL_REPLY_TO   optional, defaults to the support address on the site.
 *   CRON_SECRET      optional; when set, only Vercel's scheduler can run the daily job.
 *
 * What has been sent to each account lives in its Supabase auth app_metadata.email_lifecycle, which
 * only the server can write. Every send carries an idempotency key, so a retry or two sign-up
 * requests racing each other still send one email.
 */
const RESEND_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "Vinod from InterviewWin <vinod@mail.interviewwin.live>";

export function emailConfigured() { return Boolean(process.env.RESEND_API_KEY); }
function linkSecret() { return process.env.EMAIL_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || ""; }

export type EmailRecipient = { id: string; email: string; name?: string | null };
type SendResult = { ok: true; id: string } | { ok: false; error: string; retryable: boolean };

/** One POST to Resend. Retries once on 429 and 5xx, as Resend advises; never throws. */
async function postToResend(body: Record<string, unknown>, idempotencyKey: string, fetcher: typeof fetch = fetch): Promise<SendResult> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    try {
      response = await fetcher(RESEND_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(body),
      });
    } catch (error) {
      if (attempt === 0) { await new Promise(resolve => setTimeout(resolve, 800)); continue; }
      return { ok: false, error: error instanceof Error ? error.message : "network error", retryable: true };
    }
    const data = await response.json().catch(() => ({})) as { id?: string; message?: string };
    if (response.ok && data.id) return { ok: true, id: data.id };
    const retryable = response.status === 429 || response.status >= 500;
    if (retryable && attempt === 0) {
      const wait = Number(response.headers.get("retry-after")) || 1;
      await new Promise(resolve => setTimeout(resolve, Math.min(wait, 5) * 1000));
      continue;
    }
    return { ok: false, error: data.message || `Resend answered ${response.status}`, retryable };
  }
  return { ok: false, error: "not sent", retryable: true };
}

async function readState(db: SupabaseClient, userId: string): Promise<LifecycleState | null> {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data?.user) return null;
  const state = (data.user.app_metadata as { email_lifecycle?: LifecycleState } | undefined)?.email_lifecycle;
  return state && typeof state === "object" ? state : {};
}

/** Merges into app_metadata.email_lifecycle (Supabase merges app_metadata by top-level key). */
async function writeState(db: SupabaseClient, userId: string, update: LifecycleState) {
  const current = await readState(db, userId);
  if (current === null) return false;
  const { error } = await db.auth.admin.updateUserById(userId, { app_metadata: { email_lifecycle: { ...current, ...update } } });
  return !error;
}

/** Sends one email of the series to one account and records it. Does nothing when Resend isn't set up. */
export async function sendLifecycleEmail(db: SupabaseClient, user: EmailRecipient, kind: LifecycleKind, fetcher?: typeof fetch): Promise<SendResult | null> {
  if (!emailConfigured() || !user.email) return null;
  const secret = linkSecret();
  const unsubscribe = secret ? unsubscribeUrl(user.id, secret, SITE_URL) : `${SITE_URL}/contact`;
  const email = renderLifecycleEmail(kind, { firstName: user.name, unsubscribe });
  // Sent one by one like a personal note: no bulk-mail headers, so Gmail keeps it out of Promotions.
  const result = await postToResend({
    from: process.env.EMAIL_FROM || DEFAULT_FROM,
    to: [user.email],
    reply_to: process.env.EMAIL_REPLY_TO || supportEmail,
    subject: email.subject,
    html: email.html,
    text: email.text,
    tags: [{ name: "series", value: "onboarding" }, { name: "step", value: kind }],
  }, `${kind}/${user.id}`, fetcher);
  if (result.ok) await writeState(db, user.id, { [kind]: new Date().toISOString() });
  else console.error(`[email] ${kind} to user ${user.id} failed: ${result.error}`);
  return result;
}

/**
 * The welcome email for an account created just now, sent after the response so sign-in is never
 * slowed down. Outside a request (tests, scripts) it simply runs in the background.
 */
export function queueWelcomeEmail(db: SupabaseClient, user: EmailRecipient) {
  if (!emailConfigured()) return;
  const task = async () => { await sendLifecycleEmail(db, user, "welcome").catch(error => console.error("[email] welcome failed", error)); };
  try { after(task); } catch { void task(); }
}

/** Accounts a welcome was queued for in this server instance, so a failing send isn't retried on every request. */
const recentWelcomeAttempts = new Map<string, number>();
const WELCOME_RETRY_GAP = 10 * 60 * 1000;

export type SignedInAccount = EmailRecipient & { created_at?: string | null; app_metadata?: Record<string, unknown> | null };

/**
 * Called whenever a signed-in user's account is loaded. Supabase creates the users row itself (a
 * database trigger on sign-up), so the app never sees the moment an account is created; instead the
 * welcome goes out the first time a new account (under two days old) without one is seen. The saved
 * marker, the idempotency key and this instance's short memory keep it to one email.
 */
export function queueWelcomeIfNew(db: SupabaseClient, account: SignedInAccount, now = Date.now()) {
  if (!emailConfigured() || !account.email || !account.created_at) return false;
  const state = ((account.app_metadata || {}) as { email_lifecycle?: LifecycleState }).email_lifecycle || {};
  if (nextLifecycleEmail({ createdAt: account.created_at, now, state, triedLive: false }) !== "welcome") return false;
  if (now - (recentWelcomeAttempts.get(account.id) || 0) < WELCOME_RETRY_GAP) return false;
  recentWelcomeAttempts.set(account.id, now);
  queueWelcomeEmail(db, account);
  return true;
}

/** Marks an account as unsubscribed from the series. */
export async function optOutOfEmails(db: SupabaseClient, userId: string) {
  return writeState(db, userId, { opted_out: new Date().toISOString() });
}

export type DailyRunReport = { checked: number; sent: Partial<Record<LifecycleKind, number>>; failed: number; skipped: string | null };

/**
 * The daily job: every account created in the last two weeks gets the one email now due for it, if
 * any. Accounts that existed before this series started never get it: follow-ups need a welcome
 * first, and the welcome is only (re)tried in an account's first two days.
 */
export async function runDailyLifecycleEmails(db: SupabaseClient, now = Date.now(), fetcher?: typeof fetch): Promise<DailyRunReport> {
  const report: DailyRunReport = { checked: 0, sent: {}, failed: 0, skipped: null };
  if (!emailConfigured()) return { ...report, skipped: "RESEND_API_KEY is not set" };
  const since = new Date(now - 15 * 24 * 60 * 60 * 1000).toISOString();
  const { data: users, error } = await db.from("users").select("id, email, name, created_at").gte("created_at", since).order("created_at", { ascending: true }).limit(500);
  if (error || !users) return { ...report, skipped: error?.message || "could not read users" };

  const queue = [...users] as { id: string; email: string; name: string | null; created_at: string }[];
  const worker = async () => {
    for (let user = queue.shift(); user; user = queue.shift()) {
      report.checked++;
      if (!user.email || !user.created_at) continue;
      const state = await readState(db, user.id);
      if (state === null) continue;
      const { data: usage } = await db.from("usage_buckets").select("seconds").eq("user_id", user.id).gt("seconds", 0).limit(1);
      const kind = nextLifecycleEmail({ createdAt: user.created_at, now, state, triedLive: Boolean(usage?.length) });
      if (!kind) continue;
      const result = await sendLifecycleEmail(db, user, kind, fetcher);
      if (result?.ok) report.sent[kind] = (report.sent[kind] || 0) + 1;
      else report.failed++;
    }
  };
  // A few at a time: well under Resend's 10 requests a second.
  await Promise.all(Array.from({ length: 4 }, worker));
  return report;
}
