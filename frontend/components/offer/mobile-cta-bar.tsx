"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { FREE_MONTHLY_MINUTES, SIGNUP_HREF } from "@/lib/feature-tour";
import { hasSession, readStorage } from "@/lib/visitor-session";
import "./offer.css";

/** Places with buttons of their own, where the bar would only get in the way. */
const QUIET = ".dr, .ob, .pricing-section, .home-final, .site-footer";

/**
 * Phones only: once the hero's buttons have scrolled away, a bar at the bottom of the screen keeps the
 * free start one thumb-tap away. It steps aside where a section has its own buttons (the clips, the
 * offer card, pricing, the final call to action, the footer) and never shows for someone signed in.
 */
export function MobileCtaBar() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (hasSession(readStorage()) || !("IntersectionObserver" in window)) return;
    const hero = document.querySelector(".hhi-actions");
    let pastHero = !hero;
    const quietInView = new Set<Element>();
    const update = () => setShown(pastHero && quietInView.size === 0);
    const heroWatch = new IntersectionObserver(([entry]) => {
      pastHero = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      update();
    });
    const quietWatch = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) quietInView.add(entry.target);
        else quietInView.delete(entry.target);
      }
      update();
    });
    if (hero) heroWatch.observe(hero);
    document.querySelectorAll(QUIET).forEach(element => quietWatch.observe(element));
    return () => { heroWatch.disconnect(); quietWatch.disconnect(); };
  }, []);

  return (
    <div className={`mcb${shown ? " is-shown" : ""}`} inert={!shown || undefined}>
      <p><strong>{FREE_MONTHLY_MINUTES} free live minutes</strong><span>No card needed</span></p>
      <Link href={SIGNUP_HREF} className="mcb-button">Try it free <ArrowRight size={16} aria-hidden="true" /></Link>
    </div>
  );
}
