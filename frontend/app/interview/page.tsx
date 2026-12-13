import { preconnect } from "react-dom";
import { Workspace } from "@/components/workspace";
import { interviewView } from "@/lib/interview-navigation";

export const metadata = { title: "Your interview · InterviewWin Live", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Open the connection to the speech service while the page loads, so Start does not pay for it.
  preconnect("https://api.openai.com");
  const query = await searchParams;
  const view = typeof query.view === "string" ? query.view : query.billing ? "billing" : undefined;
  const selectedPlan = query.plan === "starter" || query.plan === "pro" || query.plan === "value" ? query.plan : undefined;
  // Arriving from a "try it free" or pricing button: a signed-out visitor is most likely new, so the
  // sign-in screen greets them as a new account. The plain /interview link is "Sign in".
  const authIntent = query.signup === "1" || view === "live" || selectedPlan ? "signup" : "signin";
  return <Workspace initialPage={interviewView(view)} initialRegister={query.signup === "1"} initialPlan={selectedPlan} authIntent={authIntent} />;
}
