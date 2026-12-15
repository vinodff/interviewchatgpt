import { createHmac, timingSafeEqual } from "node:crypto";
import { SITE_URL } from "./seo";
import { FREE_MONTHLY_MINUTES } from "./plans";

/**
 * The welcome email and the short follow-up series every new account gets, sent through Resend
 * (lib/email-sender.ts). This file is pure: what each email says, which one is due for a user, and
 * the signed unsubscribe link. It sends nothing itself.
 *
 *   Day 0  welcome     right after sign-up
 *   Day 1  try_it      only if they have not used any live minutes yet
 *   Day 3  benefits    what it does in a real interview
 *   Day 7  keep_ready  keep the app ready, invite friends, packs
 */
export type LifecycleKind = "welcome" | "try_it" | "benefits" | "keep_ready";
export const LIFECYCLE_ORDER: LifecycleKind[] = ["welcome", "try_it", "benefits", "keep_ready"];

/** What has been sent, kept on the account (Supabase auth app_metadata.email_lifecycle): ISO times. */
export type LifecycleState = Partial<Record<LifecycleKind, string>> & { opted_out?: string };

const DAY = 24 * 60 * 60 * 1000;
/** Welcome is retried by the daily job only this soon after sign-up; older accounts never get the series. */
const WELCOME_WINDOW = 2 * DAY;
/** The "try it" nudge only makes sense in the first days. */
const TRY_IT_WINDOW = { from: 1 * DAY, until: 3 * DAY };
const BENEFITS_AFTER = 3 * DAY;
const KEEP_READY_AFTER = 7 * DAY;
/** Nothing is sent to accounts older than this: a late "welcome series" email reads as spam. */
export const SERIES_ENDS_AFTER = 14 * DAY;
/**
 * Accounts from before the series went live got the welcome once, as a one-off Resend broadcast
 * (13 Dec 2026); the automatic series is only for accounts created after it.
 */
export const SERIES_STARTED_AT = Date.parse("2026-12-13T09:45:00Z");
/** Never two emails from the series within this gap. */
const MIN_GAP = 20 * 60 * 60 * 1000;

export type LifecycleInput = { createdAt: string | number | Date; now: number; state: LifecycleState; triedLive: boolean };

/** The one email due for this account now, or null. At most one per run, in order, never two within a day. */
export function nextLifecycleEmail({ createdAt, now, state, triedLive }: LifecycleInput): LifecycleKind | null {
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created) || state.opted_out) return null;
  const age = now - created;
  if (age < 0 || age > SERIES_ENDS_AFTER) return null;
  if (!state.welcome) return age <= WELCOME_WINDOW && created >= SERIES_STARTED_AT ? "welcome" : null;
  const last = Math.max(...LIFECYCLE_ORDER.map(kind => (state[kind] ? new Date(state[kind]!).getTime() : 0)));
  if (now - last < MIN_GAP) return null;
  if (!state.try_it && !triedLive && !state.benefits && age >= TRY_IT_WINDOW.from && age < TRY_IT_WINDOW.until) return "try_it";
  if (!state.benefits && age >= BENEFITS_AFTER) return "benefits";
  if (!state.keep_ready && age >= KEEP_READY_AFTER) return "keep_ready";
  return null;
}

/* ---------- signed unsubscribe link ---------- */

function sign(userId: string, secret: string) {
  return createHmac("sha256", secret).update(`email-unsubscribe:${userId}`).digest("base64url").slice(0, 32);
}
export function unsubscribeToken(userId: string, secret: string) { return sign(userId, secret); }
export function verifyUnsubscribeToken(userId: string, token: string, secret: string) {
  if (!userId || !token || !secret) return false;
  const expected = Buffer.from(sign(userId, secret));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
export function unsubscribeUrl(userId: string, secret: string, site = SITE_URL) {
  return `${site}/api/email/unsubscribe?u=${encodeURIComponent(userId)}&t=${unsubscribeToken(userId, secret)}`;
}

/* ---------- the emails ---------- */

/*
 * Written and laid out like a note one person sends another: a few short paragraphs, plain links,
 * no logo, buttons, colours, tracking parameters or address footer. Gmail files designed, heavily
 * linked mail under Promotions; a plain personal note is far more likely to land in the inbox.
 */
type Block = { p: string } | { list: string[] } | { link: string };

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
const linkHtml = (url: string) => `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`;

function toText(blocks: Block[]) {
  return blocks.map(block => ("p" in block ? block.p : "list" in block ? block.list.map(item => `- ${item}`).join("\n") : block.link)).join("\n\n");
}
function toHtml(blocks: Block[]) {
  const body = blocks.map(block => {
    if ("p" in block) return `<p>${escapeHtml(block.p).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, "<br>")}</p>`;
    if ("list" in block) return `<ul>${block.list.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
    return `<p>${linkHtml(block.link)}</p>`;
  }).join("\n");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222222">\n${body}\n</div>`;
}

export type RenderedEmail = { subject: string; html: string; text: string };

/** The subject, HTML and plain text of one email in the series. */
export function renderLifecycleEmail(kind: LifecycleKind, { firstName, unsubscribe, site = SITE_URL }: { firstName?: string | null; unsubscribe: string; site?: string }): RenderedEmail {
  const raw = (firstName || "").trim().split(/\s+/)[0] || "";
  // "VINOD" or "vinod" reads as a form letter; numbers or a lone initial aren't a name at all.
  const name = /^\p{L}{2,}$/u.test(raw) ? raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase() : "there";
  const app = `${site}/interview`;
  const sign = { p: "Vinod\nInterviewWin" };
  const stop = { p: `--\nIf you'd rather not get these emails, you can stop them here: ${unsubscribe}` };

  const emails: Record<LifecycleKind, { subject: string; blocks: Block[] }> = {
    welcome: {
      subject: "Welcome to InterviewWin",
      blocks: [
        { p: `Hi ${name},` },
        { p: "I'm Vinod, I built InterviewWin. Thanks for signing up." },
        { p: "The quickest way to see how it works: open InterviewWin, press Start, and play any \"Tell me about yourself\" interview video on YouTube in another tab. The answer shows up on your screen as soon as the question ends." },
        { link: app },
        { p: `One tip: add your resume first, so the answers use your real projects and experience. Your account has ${FREE_MONTHLY_MINUTES} free live minutes every month, so you can try it without paying anything.` },
        { p: "If something doesn't work, or you're not sure how to use it in your interview, just reply to this email. I read every reply myself." },
        sign, stop,
      ],
    },
    try_it: {
      subject: "Did you get a chance to try it?",
      blocks: [
        { p: `Hi ${name},` },
        { p: "I noticed you haven't tried a live answer in InterviewWin yet. Here's the fastest way: open the link below, press Start, and play any interview question video on YouTube. The answer shows up as soon as the question ends. It takes about a minute." },
        { link: app },
        { p: "It's much better to try it now than for the first time in a real interview." },
        { p: "Is anything stopping you? Reply and tell me, and I'll help." },
        sign, stop,
      ],
    },
    benefits: {
      subject: "How to use InterviewWin in a real interview",
      blocks: [
        { p: `Hi ${name},` },
        { p: "A few things people don't notice at first:" },
        { list: [
          "Add your resume, and the answers use your real projects and experience.",
          "In a coding round, press Ctrl+Alt+A. It reads the problem on your screen and gives you the approach and the code.",
          "For online tests and MCQs, take a screenshot of the question and you get the answer with a short reason.",
        ] },
        { p: "On a laptop, the desktop app works best, and it stays out of screen sharing:" },
        { link: `${site}/download` },
        { p: "What kind of interview are you preparing for? Reply and let me know." },
        sign, stop,
      ],
    },
    keep_ready: {
      subject: "Is your next interview coming up?",
      blocks: [
        { p: `Hi ${name},` },
        { p: "Interviews often come at short notice, so it helps to have InterviewWin ready before the call:" },
        { list: [
          "Install the desktop app and keep it on your taskbar.",
          "Add your resume and the job description, so the answers fit the role.",
        ] },
        { p: "If you need more time than the free minutes, packs start at ₹199 and the minutes never expire. You can also invite friends and earn extra minutes from your account." },
        { link: app },
        { p: "All the best for your interview. If you have any questions, just reply." },
        sign, stop,
      ],
    },
  };

  const { subject, blocks } = emails[kind];
  return { subject, html: toHtml(blocks), text: toText(blocks) };
}
