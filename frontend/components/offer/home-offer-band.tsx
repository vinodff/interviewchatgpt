import Link from "next/link";
import { ArrowRight, Gift, RotateCw } from "lucide-react";
import { FREE_MONTHLY_MINUTES, SIGNUP_HREF } from "@/lib/feature-tour";
import { REFERRALS_PER_SPIN, TOP_PRIZE_MINUTES } from "@/lib/referrals";
import { InViewVideo } from "./in-view-video";
import "./offer.css";

/** The free offer, right after the feature tour: two real offers and one clear button. */
export function HomeOfferBand() {
  return (
    <section className="ob" aria-labelledby="ob-title">
      <div className="landing-container">
        <div className="ob-card" data-reveal>
          <div className="ob-copy">
            <p className="ob-kicker">FREE TO START</p>
            <h2 id="ob-title">Try your next interview <em>free.</em></h2>
            <ul className="ob-offers">
              <li><span className="ob-icon"><Gift size={20} aria-hidden="true" /></span><span><b>{FREE_MONTHLY_MINUTES} free live minutes every month</b>No card needed. Try it on a real call.</span></li>
              <li><span className="ob-icon"><RotateCw size={20} aria-hidden="true" /></span><span><b>Spin to win up to {TOP_PRIZE_MINUTES} free minutes</b>Invite {REFERRALS_PER_SPIN} friends to unlock your spin.</span></li>
            </ul>
            <div className="ob-actions">
              <Link href={SIGNUP_HREF} className="button button-primary ob-cta">Sign up free <ArrowRight size={18} aria-hidden="true" /></Link>
              <Link href="/interview" className="ob-signin">I already have an account</Link>
            </div>
          </div>
          <div className="ob-media" aria-hidden="true">
            <InViewVideo src="/features/live.mp4" poster="/features/live.webp" />
          </div>
        </div>
      </div>
    </section>
  );
}
