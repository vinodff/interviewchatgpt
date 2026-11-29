import { CompareTable } from "@/components/blog/prose";

/**
 * Pricing models only, as published by each company in November 2026. Exact prices change often,
 * so the table names the model and currency, and the posts tell readers to confirm on each site.
 */
export function CopilotAlternativesTable() {
  return <CompareTable caption="Real-time interview copilots compared (checked November 2026)" head={["Tool", "How you pay", "Currency", "Worth knowing"]} rows={[
    ["InterviewWin", "One-time minute packs (₹199 for 20 min, ₹499 for 60, ₹999 for 150); free minutes every month", "INR, UPI and cards", "Browser and Windows/Mac desktop app; paid minutes never expire; no subscription"],
    ["Parakeet AI", "Credit packs", "USD", "Live copilot focus; short free trial"],
    ["Final Round AI", "Subscription (monthly, quarterly or annual)", "USD", "Also bundles mock interviews and resume tools"],
    ["LockedIn AI", "Subscription or credits", "USD", "Copilot plus practice features"],
    ["Cluely", "Free tier plus paid monthly plans", "USD", "A general meeting assistant, not built only for interviews"],
  ]} />;
}
