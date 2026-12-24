import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowRight, AudioLines, Check, ShieldCheck } from "lucide-react";
import { FREE_MONTHLY_MINUTES } from "@/lib/feature-tour";
import type { DesktopPlatform } from "@/lib/desktop-download";
import { DesktopDownloadButton } from "./desktop-download";
import { HomeHeroFloat } from "./home-hero-float";
import { HomeHeroVideo, WatchDemoButton } from "./home-hero-video";
import { WHATSAPP_CHANNEL_URL, WhatsAppIcon } from "./whatsapp";
import "./home-hero-intro.css";

/** Each word rises in on its own beat; `start` continues the count across lines. */
function Words({ text, start }: { text: string; start: number }) {
  return <>{text.split(" ").map((word, index) => (
    <span key={`${word}-${index}`} className="hhi-word" style={{ "--w": start + index } as CSSProperties}>{word}{" "}</span>
  ))}</>;
}

/**
 * Home hero: the live badge, headline, the free start and the download (or, on phones, the demo) on the
 * left and the demo video on the right, about 40/60 (stacked on smaller screens), with a few app tiles
 * in the far margins on wide screens.
 */
export function HomeHeroIntro({ platform }: { platform: DesktopPlatform | null }) {
  return (
    <div className="home-hero-heading hhi">
      <div className="hhi-glow" aria-hidden="true"><i /><i /><i /></div>
      <HomeHeroFloat />
      <div className="hhi-copy">
        <div className="hhi-text">
        <p className="hhi-eyebrow">
          <span className="hhi-eyebrow-rank">
            <AudioLines size={17} strokeWidth={2.2} aria-hidden="true" />
            Live
          </span>{" "}
          <span className="hhi-eyebrow-text">AI Interview <span className="hhi-eyebrow-accent">Assistant</span></span>
        </p>
        <h1 className="hhi-title">
          <span className="hhi-line"><Words text="Crack" start={0} /><span className="hhi-highlight"><Words text="every interview." start={1} /></span></span>
          <span className="hhi-line"><Words text="Land the job you want." start={3} /></span>
        </h1>
        <p className="home-intro hhi-intro">InterviewWin is a real-time AI interview assistant that listens to questions and suggests answers based on your resume and project notes. Use it on your phone, in a browser or on desktop.</p>
        <div className="landing-actions hhi-actions">
          <Link href="/interview?view=live" className="button button-primary hhi-cta">Try it free <ArrowRight size={18} /></Link>
          <DesktopDownloadButton platform={platform} className="hhi-secondary hhi-pointer-only" iconClassName="hhi-os" />
          <WatchDemoButton className="hhi-secondary hhi-touch-only" iconClassName="hhi-os" />
        </div>
        <ul className="hhi-free" aria-label="Free to start">
          <li><Check size={15} strokeWidth={2.6} aria-hidden="true" /> {FREE_MONTHLY_MINUTES} free live minutes every month</li>
          <li><Check size={15} strokeWidth={2.6} aria-hidden="true" /> No card needed</li>
        </ul>
        <p className="hhi-fineprint">
          <span><ShieldCheck size={14} aria-hidden="true" /> Use with everyone’s permission</span>
          <a href={WHATSAPP_CHANNEL_URL} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={15} /> Join our WhatsApp channel</a>
        </p>
        </div>
        <HomeHeroVideo />
      </div>
    </div>
  );
}
