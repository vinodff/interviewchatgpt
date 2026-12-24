import Link from "next/link";
import { PackCalculator } from "@/components/blog/pack-calculator";
import { CompareTable } from "@/components/blog/prose";
import { FREE_MONTHLY_MINUTES, PAID_PLANS } from "@/lib/plans";

export function CopilotAlternativesTable() {
  return <>
    <CompareTable caption="Public plans checked 24 December 2026. Each provider name opens its published terms." head={["Provider", "Payment options", "What to check"]} rows={[
      [<Link key="iw" href="/plans">InterviewWin</Link>, "One-time packs in INR from ₹" + PAID_PLANS.starter.amountInr, FREE_MONTHLY_MINUTES + " free minutes each month. Paid minutes carry over. No subscription."],
      [<a key="pk" href="https://www.parakeet-ai.com/interview-assistant">Parakeet AI</a>, "Credits or a plan", "Ten free calls of up to ten minutes each. Paid credit calls use half a credit per 30-minute block."],
      [<a key="fr" href="https://docs.frai.pro/docs/getting-started/subscribe-and-plans">Final Round AI</a>, "Pro subscription for live calls", "You can set up the app for free. Check the full amount due at checkout for the selected billing cycle."],
      [<a key="li" href="https://www.lockedinai.com/pricing">LockedIn AI</a>, "Credits, Unlimited or Lifetime", "The Credits plan includes 400 minutes a month. Compare that with the time you expect to use."],
      [<a key="cl" href="https://cluely.com/pricing">Cluely</a>, "Free Starter and paid plans", "Starter limits both AI responses and meeting notes. Check the billing period when comparing prices."],
    ]} />
    <p>InterviewWin publishes this comparison. Offers can change. Confirm the current limits and renewal terms with each provider.</p>
    <PackCalculator />
  </>;
}
