"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AudioLines, Play } from "lucide-react";
import { DEMO_STARTED_EVENT, DEMO_VIDEO, PLAY_DEMO_EVENT } from "@/lib/demo-video";

/**
 * The demo video in the home hero. It shows our own poster first and loads YouTube only when played,
 * so the page stays fast and nothing from YouTube runs until a visitor asks for it. A "watch the demo"
 * button elsewhere on the page can start it too; once it plays, the page is told so the sign-up offer
 * waits instead of covering the video.
 */
export function HomeHeroVideo() {
  const [playing, setPlaying] = useState(false);
  const figure = useRef<HTMLElement>(null);

  useEffect(() => {
    const play = () => {
      setPlaying(true);
      figure.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    window.addEventListener(PLAY_DEMO_EVENT, play);
    return () => window.removeEventListener(PLAY_DEMO_EVENT, play);
  }, []);
  useEffect(() => { if (playing) window.dispatchEvent(new Event(DEMO_STARTED_EVENT)); }, [playing]);

  return (
    <figure className="hhv" id="demo" ref={figure}>
      <div className="hhv-frame">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${DEMO_VIDEO.id}?autoplay=1&rel=0&playsinline=1`}
            title={DEMO_VIDEO.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button type="button" className="hhv-poster" onClick={() => setPlaying(true)} aria-label={`Play Meet InterviewWin Full demo · ${DEMO_VIDEO.duration}`}>
            <Image src={DEMO_VIDEO.poster} alt="" fill priority sizes="(min-width: 1100px) 820px, 100vw" />
            <span className="hhv-top">
              <span className="hhv-logo"><AudioLines size={22} strokeWidth={2.2} aria-hidden="true" /></span>
              <span className="hhv-heading"><b>Meet InterviewWin</b><small>Full demo · {DEMO_VIDEO.duration}</small></span>
            </span>
            <span className="hhv-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30"><path d="M8 5.5v13l11-6.5z" fill="#fff" /></svg></span>
          </button>
        )}
      </div>
      <figcaption>{DEMO_VIDEO.caption}</figcaption>
    </figure>
  );
}

/** For phones, where the desktop app can't be installed: plays the demo video instead. */
export function WatchDemoButton({ className, iconClassName }: { className?: string; iconClassName?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(PLAY_DEMO_EVENT))}>
      <span className={iconClassName}><Play size={12} fill="currentColor" aria-hidden="true" /></span> Watch the {DEMO_VIDEO.duration} demo
    </button>
  );
}
