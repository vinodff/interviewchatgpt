"use client";

import { useState } from "react";
import Image from "next/image";
import { TUTORIAL_VIDEO, videoSeconds } from "@/lib/demo-video";

/** The full tutorial on /download. Like the home demo, nothing loads from YouTube until it is played. */
export function TutorialVideo() {
  const [start, setStart] = useState<number | null>(null);
  return (
    <section className="landing-container tutorial-video" id="tutorial" aria-labelledby="tutorial-video-title">
      <div className="download-heading"><p className="eyebrow">VIDEO TUTORIAL</p><h2 id="tutorial-video-title">See how to install and use it.</h2></div>
      <div className="tutorial-video-grid">
        <div className="tutorial-video-frame">
          {start === null ? (
            <button type="button" className="tutorial-video-poster" onClick={() => setStart(0)} aria-label={`Play the InterviewWin tutorial (${TUTORIAL_VIDEO.duration})`}>
              <Image src={TUTORIAL_VIDEO.poster} alt="" fill sizes="(min-width: 900px) 720px, 100vw" />
              <span className="tutorial-video-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30"><path d="M8 5.5v13l11-6.5z" fill="#fff" /></svg></span>
            </button>
          ) : (
            <iframe
              key={start}
              src={`https://www.youtube-nocookie.com/embed/${TUTORIAL_VIDEO.id}?autoplay=1&rel=0&playsinline=1&start=${start}`}
              title={TUTORIAL_VIDEO.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          )}
        </div>
        <div className="tutorial-video-chapters">
          <h3>Jump to a step</h3>
          <ul>{TUTORIAL_VIDEO.chapters.map(({ at, title }) => <li key={at}><button type="button" onClick={() => setStart(videoSeconds(at))}><span>{at}</span>{title}</button></li>)}</ul>
          <a href={`https://www.youtube.com/watch?v=${TUTORIAL_VIDEO.id}`} target="_blank" rel="noopener noreferrer">Watch on YouTube</a>
        </div>
      </div>
    </section>
  );
}
