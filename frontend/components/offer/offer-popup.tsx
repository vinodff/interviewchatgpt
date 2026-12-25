"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Gift, RotateCw, X } from "lucide-react";
import { FREE_MONTHLY_MINUTES, SIGNUP_HREF } from "@/lib/feature-tour";
import { REFERRALS_PER_SPIN, TOP_PRIZE_MINUTES } from "@/lib/referrals";
import { offerDue, OFFER_AFTER_DEMO_MS, OFFER_DELAY_MS, OFFER_SCROLL_SHARE, recordOfferShown } from "@/lib/offer-popup";
import { DEMO_STARTED_EVENT } from "@/lib/demo-video";
import { hasSession, readStorage } from "@/lib/visitor-session";
import "./offer.css";

/** Leave reading and practice pages clear. A sign-up link is already in the header. */
const OFFER_PATHS = new Set(["/plans", "/download"]);


/**
 * A free sign-up offer for visitors who have not signed up yet. It appears once, after about 15
 * seconds, halfway down the page, or when the pointer heads for the tab bar, whichever comes first,
 * and then rests for a week. While the demo video plays the timer waits for it to end. Escape, the
 * close button or the backdrop dismisses it.
 */
export function OfferPopup() {
  const pathname = usePathname();
  return OFFER_PATHS.has(pathname) ? <PageOffer key={pathname} /> : null;
}

function PageOffer() {
  const [open, setOpen] = useState(false);
  const cta = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (window.matchMedia("(max-width: 768px)").matches) return;
    const storage = readStorage();
    if (hasSession(storage) || !offerDue(storage, Date.now())) return;
    const startedAt = Date.now();
    let done = false;
    const show = () => {
      if (done) return;
      // Keep resource links usable when a visitor jumps directly to the footer.
      const footer = document.querySelector(".site-footer");
      if (footer && footer.getBoundingClientRect().top < window.innerHeight) return;
      done = true;
      recordOfferShown(storage, Date.now());
      setOpen(true);
      cleanup();
    };
    const onScroll = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable > 0 && window.scrollY / scrollable >= OFFER_SCROLL_SHARE) show();
    };
    // Leaving through the top of the window (toward the tab bar or the address bar), after a moment on the page.
    const onLeave = (event: MouseEvent) => { if (!event.relatedTarget && event.clientY <= 0 && Date.now() - startedAt > 4000) show(); };
    let timer = window.setTimeout(show, OFFER_DELAY_MS);
    // Someone watching the demo is already interested: let the video finish first.
    const onDemo = () => { window.clearTimeout(timer); timer = window.setTimeout(show, OFFER_AFTER_DEMO_MS); };
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("mouseout", onLeave);
    window.addEventListener(DEMO_STARTED_EVENT, onDemo);
    function cleanup() {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("mouseout", onLeave);
      window.removeEventListener(DEMO_STARTED_EVENT, onDemo);
    }
    return cleanup;
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    cta.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.documentElement.style.overflow = overflow; previous?.focus?.(); };
  }, [open]);

  if (!open) return null;
  const track = () => { try { (window as unknown as { fbq?: (...args: unknown[]) => void }).fbq?.("trackCustom", "OfferPopupSignup"); } catch { /* tracking is optional */ } };
  return (
    <div className="op" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="op-card" role="dialog" aria-modal="true" aria-labelledby="op-title" aria-describedby="op-offers">
        <button type="button" className="op-close" aria-label="Close" onClick={() => setOpen(false)}><X size={18} /></button>
        <div className="op-media" aria-hidden="true">
          <video src="/features/live.mp4" poster="/features/live.webp" muted playsInline loop autoPlay />
          <span className="op-badge">FREE TO START</span>
        </div>
        <div className="op-body">
          <h2 id="op-title">Try your next interview <em>free.</em></h2>
          <ul id="op-offers" className="ob-offers">
            <li><span className="ob-icon"><Gift size={19} aria-hidden="true" /></span><span><b>{FREE_MONTHLY_MINUTES} free live minutes every month</b>No card needed. Try it on a real call.</span></li>
            <li><span className="ob-icon"><RotateCw size={19} aria-hidden="true" /></span><span><b>Spin to win up to {TOP_PRIZE_MINUTES} free minutes</b>Invite {REFERRALS_PER_SPIN} friends to unlock your spin.</span></li>
          </ul>
          <Link ref={cta} href={SIGNUP_HREF} className="button button-primary op-cta" onClick={() => { track(); setOpen(false); }}>Sign up free <ArrowRight size={18} aria-hidden="true" /></Link>
          <button type="button" className="op-later" onClick={() => setOpen(false)}>Maybe later</button>
          <p className="op-note">Sign up with Google or email.</p>
        </div>
      </div>
    </div>
  );
}
