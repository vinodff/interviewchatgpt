import { optOutOfEmails } from "@/lib/email-sender";
import { verifyUnsubscribeToken } from "@/lib/lifecycle-emails";
import { getServiceClientSafe } from "@/lib/supabase-server";

/**
 * The "Unsubscribe from these tips" link in every onboarding email. Opening the link only shows a
 * button (mail scanners open links on their own, and must not unsubscribe anyone); the button, and
 * Gmail's or Yahoo's one-click unsubscribe (List-Unsubscribe-Post), POST here to opt out.
 */
const secret = () => process.env.EMAIL_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

function page(title: string, body: string, status = 200) {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} · InterviewWin</title></head>
<body style="margin:0;background:#f2f6f1;font-family:Arial,Helvetica,sans-serif;color:#1f2d27"><main style="max-width:460px;margin:12vh auto;padding:32px 28px;background:#fff;border:1px solid #dfe8db;border-radius:16px;text-align:center">
<h1 style="margin:0 0 12px;font-size:24px;color:#0f2a22">${title}</h1>${body}
<p style="margin:24px 0 0;font-size:14px"><a href="/" style="color:#12614a;font-weight:bold">Back to InterviewWin</a></p></main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

function params(request: Request) {
  const url = new URL(request.url);
  return { userId: url.searchParams.get("u") || "", token: url.searchParams.get("t") || "" };
}

export async function GET(request: Request) {
  const { userId, token } = params(request);
  if (!verifyUnsubscribeToken(userId, token, secret())) return page("This link has expired", '<p style="font-size:16px;line-height:1.6">Reply to any of our emails and we will take you off the list.</p>', 400);
  const action = `/api/email/unsubscribe?u=${encodeURIComponent(userId)}&t=${encodeURIComponent(token)}`;
  return page("Stop the InterviewWin tips?", `<p style="font-size:16px;line-height:1.6">You will stop getting the welcome tips and reminders. Your account and minutes stay as they are.</p>
<form method="post" action="${action}"><button type="submit" style="margin-top:8px;padding:14px 24px;border:0;border-radius:10px;background:#12614a;color:#fff;font-size:16px;font-weight:bold;cursor:pointer">Unsubscribe</button></form>`);
}

export async function POST(request: Request) {
  const { userId, token } = params(request);
  if (!verifyUnsubscribeToken(userId, token, secret())) return page("This link has expired", '<p style="font-size:16px;line-height:1.6">Reply to any of our emails and we will take you off the list.</p>', 400);
  const db = getServiceClientSafe();
  const done = db ? await optOutOfEmails(db, userId) : false;
  if (!done) return page("Something went wrong", '<p style="font-size:16px;line-height:1.6">Please try again in a moment, or reply to any of our emails.</p>', 503);
  return page("You are unsubscribed", '<p style="font-size:16px;line-height:1.6">You will not get these tips again. Your account and minutes stay as they are.</p>');
}
