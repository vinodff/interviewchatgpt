import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowRight, ShieldCheck, Trophy } from "lucide-react";
import type { DesktopPlatform } from "@/lib/desktop-download";
import { DesktopDownloadButton } from "./desktop-download";
import { HomeHeroFloat } from "./home-hero-float";
import { WHATSAPP_CHANNEL_URL, WhatsAppIcon } from "./whatsapp";
import "./home-hero-intro.css";

/** Each word rises in on its own beat; `start` continues the count across lines. */
function Words({ text, start }: { text: string; start: number }) {
  return <>{text.split(" ").map((word, index) => (
    <span key={`${word}-${index}`} className="hhi-word" style={{ "--w": start + index } as CSSProperties}>{word}{" "}</span>
  ))}</>;
}

/**
 * Home hero: the #1 badge, headline, start and download actions, floating app tiles. Kept to what
 * a visitor needs before the preview below; call apps, resume answers and free minutes are shown
 * by the tiles, the intro and the banner.
 */
export function HomeHeroIntro({ platform }: { platform: DesktopPlatform | null }) {
  return (
    <div className="home-hero-heading hhi">
      <div className="hhi-glow" aria-hidden="true"><i /><i /><i /></div>
      <HomeHeroFloat />
      <div className="hhi-copy">
        <p className="hhi-eyebrow">
          <span className="hhi-eyebrow-rank">
            <Trophy size={17} strokeWidth={2.2} aria-hidden="true" />
            #1
          </span>{" "}
          <span className="hhi-eyebrow-text">AI for <span className="hhi-eyebrow-accent">Interviews</span></span>
        </p>
        <h1 className="hhi-title">
          <span className="hhi-line"><Words text="Crack" start={0} /><span className="hhi-highlight"><Words text="every interview." start={1} /></span></span>
          <span className="hhi-line"><Words text="Land the job you want." start={3} /></span>
        </h1>
        <p className="home-intro hhi-intro">The real-time AI interview assistant: it hears the question, pulls from your resume, and puts a clear, confident answer on your screen in seconds.</p>
        <div className="landing-actions hhi-actions">
          <Link href="/interview?view=live" className="button button-primary hhi-cta">Start live interview <ArrowRight size={18} /></Link>
          <DesktopDownloadButton platform={platform} className="hhi-secondary" iconClassName="hhi-os" />
        </div>
        <p className="hhi-fineprint">
          <span><ShieldCheck size={14} aria-hidden="true" /> Use with everyone’s permission</span>
          <a href={WHATSAPP_CHANNEL_URL} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={15} /> Join our WhatsApp channel</a>
        </p>
      </div>
    </div>
  );
}
