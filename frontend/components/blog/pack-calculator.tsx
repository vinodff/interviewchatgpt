"use client";

import { GuideLink } from "./guide-link";
import { useState } from "react";
import { packEstimate } from "@/lib/practice-tools";
import { PAID_PLANS } from "@/lib/plans";

export function PackCalculator() {
  const [calls, setCalls] = useState("2");
  const [duration, setDuration] = useState("45");
  const [balance, setBalance] = useState("0");
  const result = balance.trim() ? packEstimate(Number(calls), Number(duration), Number(balance)) : null;
  const total = Number(calls) * Number(duration);
  return <section className="practice-panel pack-tool" aria-label="InterviewWin minute calculator">
    <div className="practice-label">InterviewWin minute calculator</div>
    <div className="practice-fields">
      <label>Calls<input type="number" inputMode="numeric" min={1} max={20} value={calls} onChange={e => setCalls(e.target.value)} /></label>
      <label>Minutes per call<input type="number" inputMode="numeric" min={1} max={180} value={duration} onChange={e => setDuration(e.target.value)} /></label>
      <label>Minutes available<input type="number" inputMode="numeric" min={0} max={10000} value={balance} onChange={e => setBalance(e.target.value)} /></label>
    </div>
    <div className="practice-result" role="status">
      {result ? <>
        <strong>{total} min of calls · ₹{result.price.toLocaleString("en-IN")} estimated spend</strong>
        <p>{result.price ? Object.values(PAID_PLANS).map(plan => {
          const count = result.items.filter(name => name === plan.name).length;
          return count ? count + " × " + plan.name + " (" + plan.minutes + " min)" : "";
        }).filter(Boolean).join(" + ") : "Your available minutes cover these calls."}</p>
        <p>{result.minutes + Number(balance) - total} min left if all calls finish on time.</p>
      </> : "Enter whole numbers for 1–20 calls, 1–180 minutes each and 0–10,000 available minutes."}
    </div>
    <p className="practice-hint">Enter only minutes you can use before the calls end. This estimate uses standard pack prices, excludes discounts and assumes you can buy multiple packs separately.</p>
    <GuideLink href="/plans">See current packs and payment options →</GuideLink>
  </section>;
}
