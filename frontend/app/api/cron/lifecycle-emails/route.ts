import { runDailyLifecycleEmails } from "@/lib/email-sender";
import { getServiceClientSafe } from "@/lib/supabase-server";

// Runs once a day (vercel.json → crons): sends each new account the follow-up email due for it.
export const maxDuration = 60;

export async function GET(request: Request) {
  // With CRON_SECRET set in Vercel, only Vercel's scheduler (which sends it as a bearer token) can run
  // this. Without it the job is still safe to call: each email goes to each account at most once.
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ detail: "Not allowed." }, { status: 401 });
  const db = getServiceClientSafe();
  if (!db) return Response.json({ detail: "Supabase is not configured." }, { status: 503 });
  const report = await runDailyLifecycleEmails(db);
  return Response.json(report);
}
