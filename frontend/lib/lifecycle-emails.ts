import { createHmac, timingSafeEqual } from "node:crypto";
import { SITE_URL } from "./seo";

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

const FONT = "Arial, Helvetica, sans-serif";
const DEMO_URL = "https://youtu.be/lPIeIPc7U8M";
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
const track = (url: string, campaign: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=email&utm_medium=lifecycle&utm_campaign=${campaign}`;

const p = (inner: string, { size = 16, bottom = 16, top = 0, bold = false } = {}) =>
  `<p style="margin-top:${top}px;margin-bottom:${bottom}px;margin-left:0;margin-right:0;font-family:${FONT};font-size:${size}px;line-height:1.6;color:#1f2d27;font-weight:${bold ? "bold" : "normal"};">${inner}</p>`;
const link = (label: string, url: string) => `<a href="${url}" target="_blank" style="color:#12614a;font-weight:bold;text-decoration:underline;">${label}</a>`;
const button = (label: string, url: string) =>
  `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="margin-top:8px;margin-bottom:20px;"><tr><td bgcolor="#12614a" style="background-color:#12614a;border-radius:10px;"><a href="${url}" target="_blank" style="display:inline-block;padding-top:14px;padding-bottom:14px;padding-left:26px;padding-right:26px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:10px;">${label}</a></td></tr></table>`;
const steps = (items: string[]) =>
  `<table cellpadding="0" cellspacing="0" border="0" role="presentation" width="100%" style="margin-bottom:8px;">${items.map((item, index) =>
    `<tr><td valign="top" width="34" style="padding-top:2px;padding-bottom:12px;"><table cellpadding="0" cellspacing="0" border="0" role="presentation"><tr><td width="24" height="24" align="center" bgcolor="#d7efe1" style="background-color:#d7efe1;border-radius:12px;font-family:${FONT};font-size:13px;line-height:24px;font-weight:bold;color:#12614a;">${index + 1}</td></tr></table></td><td valign="top" style="padding-bottom:12px;font-family:${FONT};font-size:16px;line-height:1.55;color:#1f2d27;">${item}</td></tr>`).join("")}</table>`;
const bullets = (items: string[]) =>
  `<table cellpadding="0" cellspacing="0" border="0" role="presentation" width="100%" style="margin-bottom:8px;">${items.map(item =>
    `<tr><td valign="top" width="26" style="padding-top:1px;padding-bottom:12px;font-family:${FONT};font-size:16px;line-height:1.55;color:#12614a;font-weight:bold;">&#10003;</td><td valign="top" style="padding-bottom:12px;font-family:${FONT};font-size:16px;line-height:1.55;color:#1f2d27;">${item}</td></tr>`).join("")}</table>`;
const signature = p("Vinod<br>Founder, InterviewWin", { top: 8, bottom: 0 });

function page(preheader: string, body: string, unsubscribe: string, site: string) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<title>InterviewWin</title>
</head>
<body style="margin-top:0;margin-bottom:0;margin-left:0;margin-right:0;padding-top:0;padding-bottom:0;padding-left:0;padding-right:0;background-color:#f2f6f1;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#f2f6f1;">${preheader}</div>
<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" bgcolor="#f2f6f1" style="background-color:#f2f6f1;">
<tr><td align="center" style="padding-top:28px;padding-bottom:28px;padding-left:12px;padding-right:12px;">
<table width="600" cellpadding="0" cellspacing="0" border="0" role="presentation" style="width:100%;max-width:600px;">
<tr><td style="padding-bottom:18px;"><table cellpadding="0" cellspacing="0" border="0" role="presentation"><tr>
<td valign="middle"><img src="${site}/desktop-app-icon.png" width="36" height="36" alt="InterviewWin" border="0" style="display:block;width:36px;height:36px;border-radius:9px;"></td>
<td valign="middle" style="padding-left:10px;font-family:${FONT};font-size:19px;line-height:24px;font-weight:bold;color:#0f2a22;">InterviewWin</td>
</tr></table></td></tr>
<tr><td bgcolor="#ffffff" style="background-color:#ffffff;border-radius:16px;padding-top:32px;padding-bottom:32px;padding-left:30px;padding-right:30px;border-top:1px solid #dfe8db;border-bottom:1px solid #dfe8db;border-left:1px solid #dfe8db;border-right:1px solid #dfe8db;">
${body}
</td></tr>
<tr><td align="center" style="padding-top:20px;padding-left:8px;padding-right:8px;font-family:${FONT};font-size:12px;line-height:1.6;color:#6a7a71;">
You are getting this because you signed up at interviewwin.live. <a href="${unsubscribe}" target="_blank" style="color:#6a7a71;text-decoration:underline;">Unsubscribe from these tips</a>.<br>
InterviewWin &middot; Sakhinetipalli, East Godavari, Andhra Pradesh 533251, India
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export type RenderedEmail = { subject: string; html: string; text: string };

/** The subject, HTML and plain text of one email in the series. */
export function renderLifecycleEmail(kind: LifecycleKind, { firstName, unsubscribe, site = SITE_URL }: { firstName?: string | null; unsubscribe: string; site?: string }): RenderedEmail {
  const name = escapeHtml((firstName || "").trim().split(/\s+/)[0] || "there");
  const live = `${site}/interview?view=live`;
  const hello = p(`Hi ${name},`, { size: 17, bold: true });
  const footer = `\n\nVinod\nFounder, InterviewWin\n\nUnsubscribe from these tips: ${unsubscribe}`;
  switch (kind) {
    case "welcome": return {
      subject: "Welcome to InterviewWin: your 2 free minutes are ready",
      html: page("Here is how to get your first live answer in under a minute.", hello +
        p("Thanks for joining InterviewWin. Your account comes with <b>2 free live minutes every month</b>. No card needed.") +
        p("Here is how to get your first answer in under a minute:", { bottom: 12 }) +
        steps([
          "<b>Add your resume.</b> Answers come from your real projects and experience, so they sound like you.",
          "<b>Open Live interview</b> and choose your microphone. On a laptop, share the tab or window with the interview too.",
          "<b>Press Start.</b> When the interviewer finishes a question, a clear answer appears on your screen.",
        ]) +
        button("Start your first interview", track(live, "welcome")) +
        p(`Prefer to watch first? ${link("See the 1:41 demo", DEMO_URL)}.`) +
        p("If you get stuck, just reply to this email. I read every reply.") + signature, unsubscribe, site),
      text: `Hi ${name},\n\nThanks for joining InterviewWin. Your account comes with 2 free live minutes every month. No card needed.\n\nHere is how to get your first answer in under a minute:\n1. Add your resume. Answers come from your real projects and experience.\n2. Open Live interview and choose your microphone. On a laptop, share the tab or window with the interview too.\n3. Press Start. When the interviewer finishes a question, a clear answer appears on your screen.\n\nStart your first interview: ${track(live, "welcome")}\nWatch the 1:41 demo: ${DEMO_URL}\n\nIf you get stuck, just reply to this email. I read every reply.${footer}`,
    };
    case "try_it": return {
      subject: "Your 2 free minutes are still waiting",
      html: page("Try InterviewWin on a practice question in 60 seconds.", hello +
        p("You signed up for InterviewWin but haven't tried a live answer yet. The best time to try it is <b>before</b> your real interview, not during it.") +
        p("Here is a 60-second test:", { bottom: 12 }) +
        steps([
          "Open InterviewWin and press <b>Start</b>.",
          "In another tab, play any <b>&ldquo;Tell me about yourself&rdquo;</b> interview video on YouTube.",
          "Watch the answer appear on your screen as soon as the question ends.",
        ]) +
        p("It uses less than one of your free minutes.") +
        button("Try it now", track(live, "try_it")) + signature, unsubscribe, site),
      text: `Hi ${name},\n\nYou signed up for InterviewWin but haven't tried a live answer yet. The best time to try it is before your real interview, not during it.\n\nHere is a 60-second test:\n1. Open InterviewWin and press Start.\n2. In another tab, play any "Tell me about yourself" interview video on YouTube.\n3. Watch the answer appear on your screen as soon as the question ends.\n\nIt uses less than one of your free minutes.\n\nTry it now: ${track(live, "try_it")}${footer}`,
    };
    case "benefits": return {
      subject: "5 ways InterviewWin helps in a real interview",
      html: page("Resume answers, coding rounds, MCQ tests and more.", hello +
        p("Here is what InterviewWin does when the real call comes:", { bottom: 12 }) +
        bullets([
          "<b>Answers in your words.</b> It reads your resume and project notes, so every answer sounds like you.",
          "<b>Coding rounds.</b> Press Ctrl+Alt+A and it reads the problem on your screen: the approach, clean code, and time and space complexity.",
          "<b>Online tests and MCQs.</b> Every answer comes with a one-line reason. Long question? Add up to 8 screenshots.",
          "<b>Follow-up questions.</b> It remembers the whole conversation, so your answers stay consistent.",
          "<b>A desktop app that stays private.</b> It stays out of screen shares and recordings. Only you see the answers.",
        ]) +
        button("Open InterviewWin", track(live, "benefits")) +
        p(`On a laptop? ${link("Get the desktop app", track(`${site}/download`, "benefits"))}.`) + signature, unsubscribe, site),
      text: `Hi ${name},\n\nHere is what InterviewWin does when the real call comes:\n- Answers in your words: it reads your resume and project notes, so every answer sounds like you.\n- Coding rounds: press Ctrl+Alt+A and it reads the problem on your screen: the approach, clean code, and time and space complexity.\n- Online tests and MCQs: every answer comes with a one-line reason. Long question? Add up to 8 screenshots.\n- Follow-up questions: it remembers the whole conversation, so your answers stay consistent.\n- A desktop app that stays private: it stays out of screen shares and recordings. Only you see the answers.\n\nOpen InterviewWin: ${track(live, "benefits")}\nGet the desktop app: ${track(`${site}/download`, "benefits")}${footer}`,
    };
    case "keep_ready": return {
      subject: "Interview coming up? Keep InterviewWin one click away",
      html: page("Plus: invite friends and spin for up to 100 free minutes.", hello +
        p("Interviews often come at short notice. Two minutes now saves a scramble later:", { bottom: 12 }) +
        bullets([
          `<b>Install the desktop app</b> and keep it on your taskbar. ${link("Download it here", track(`${site}/download`, "keep_ready"))}.`,
          "<b>Add your resume and the job description</b>, so answers are ready the moment the call starts.",
        ]) +
        p(`<b>Want more free time?</b> Invite 5 friends and spin to win up to 100 free minutes. ${link("Invite friends", track(`${site}/interview?view=billing`, "keep_ready"))}.`) +
        p(`<b>Need minutes for a full interview loop?</b> One-time packs start at &#8377;199, and paid minutes never expire. ${link("See packs", track(`${site}/plans`, "keep_ready"))}.`) +
        button("Open InterviewWin", track(live, "keep_ready")) +
        p("Good luck. You've got this.") + signature, unsubscribe, site),
      text: `Hi ${name},\n\nInterviews often come at short notice. Two minutes now saves a scramble later:\n- Install the desktop app and keep it on your taskbar: ${track(`${site}/download`, "keep_ready")}\n- Add your resume and the job description, so answers are ready the moment the call starts.\n\nWant more free time? Invite 5 friends and spin to win up to 100 free minutes: ${track(`${site}/interview?view=billing`, "keep_ready")}\nNeed minutes for a full interview loop? One-time packs start at Rs 199, and paid minutes never expire: ${track(`${site}/plans`, "keep_ready")}\n\nOpen InterviewWin: ${track(live, "keep_ready")}\n\nGood luck. You've got this.${footer}`,
    };
  }
}
