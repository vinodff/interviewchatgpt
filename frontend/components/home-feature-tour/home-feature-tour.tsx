"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { SIGNUP_HREF, TOUR_FEATURES } from "@/lib/feature-tour";
import "./home-feature-tour.css";

const clip = (id: string) => `/features/${id}.mp4`;
const poster = (id: string) => `/features/${id}.webp`;
const quietly = (promise: Promise<void> | undefined) => { promise?.catch(() => undefined); };

/**
 * Every feature, shown working as the visitor scrolls. On wide screens a sticky screen plays the clip
 * of the feature in the middle of the viewport; on phones each feature carries its own clip, which
 * plays while it is on screen. Clips are muted, load only when needed, and stay still for visitors
 * who ask for reduced motion.
 */
export function HomeFeatureTour() {
  const [active, setActive] = useState(0);
  const [progress, setProgress] = useState(0);
  const steps = useRef<(HTMLElement | null)[]>([]);
  const stage = useRef<(HTMLVideoElement | null)[]>([]);
  const inline = useRef<(HTMLVideoElement | null)[]>([]);
  const section = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);
  /** The tour is within about a screen of the viewport: time to ready the sticky screen's first clips. */
  const [near, setNear] = useState(false);

  // The feature whose text crosses the middle of the screen is the one being shown.
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
    }, { rootMargin: "-48% 0px -48% 0px" });
    steps.current.forEach(step => { if (step) observer.observe(step); });
    return () => observer.disconnect();
  }, []);

  // Nothing plays while the tour is off screen.
  useEffect(() => {
    const element = section.current;
    if (!element || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    const approach = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setNear(true); approach.disconnect(); } }, { rootMargin: "100% 0px" });
    observer.observe(element);
    approach.observe(element);
    return () => { observer.disconnect(); approach.disconnect(); };
  }, []);

  // The sticky screen plays only the active clip, from the start, and readies the next one.
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    stage.current.forEach((video, index) => {
      if (!video) return;
      // Phones hide the sticky screen (no offsetParent): its clips never download there.
      if (near && (index === active || index === active + 1) && video.offsetParent !== null) video.preload = "auto";
      if (index === active && inView && video.offsetParent !== null && !still) { if (video.paused) quietly(video.play()); }
      else { video.pause(); if (index !== active) video.currentTime = 0; }
    });
    const video = stage.current[active];
    if (!video) return;
    const tick = () => setProgress(video.duration ? video.currentTime / video.duration : 0);
    tick();
    video.addEventListener("timeupdate", tick);
    return () => video.removeEventListener("timeupdate", tick);
  }, [active, inView, near]);

  // On phones each clip plays while it is on screen.
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const video = entry.target as HTMLVideoElement;
        if (entry.isIntersecting && video.offsetParent !== null && !still) { video.preload = "auto"; quietly(video.play()); }
        else video.pause();
      }
    }, { threshold: .55 });
    inline.current.forEach(video => { if (video) observer.observe(video); });
    return () => observer.disconnect();
  }, []);

  const goTo = (index: number) => steps.current[index]?.scrollIntoView({ behavior: "smooth", block: "center" });
  const current = TOUR_FEATURES[active];

  return (
    <section ref={section} className="ft" aria-labelledby="ft-title">
      <div className="landing-container">
        <div className="ft-heading" data-reveal>
          <p className="home-kicker">SEE EVERY FEATURE</p>
          <h2 id="ft-title">Watch it work, <em>feature by feature.</em></h2>
          <p>Scroll through a real session. Every clip is the actual app on a real interview screen.</p>
        </div>
        <div className="ft-grid">
          <ol className="ft-steps">
            {TOUR_FEATURES.map((feature, index) => (
              <li key={feature.id} data-index={index} ref={element => { steps.current[index] = element; }} className={`ft-step ${index === active ? "is-active" : ""}`} aria-current={index === active ? "step" : undefined}>
                <div className="ft-inline">
                  <video ref={element => { inline.current[index] = element; }} src={clip(feature.id)} poster={near ? poster(feature.id) : undefined} muted playsInline loop preload="none" aria-hidden="true" />
                </div>
                <div className="ft-body">
                  <span className="ft-num" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                  <p className="ft-kicker">{feature.kicker}</p>
                  <h3>{feature.title}</h3>
                  <p className="ft-text">{feature.text}</p>
                  <Link href={SIGNUP_HREF} className="ft-try">Try it free <ArrowRight size={15} aria-hidden="true" /></Link>
                </div>
              </li>
            ))}
          </ol>
          <div className="ft-stage" aria-hidden="true">
            <div className="ft-frame">
              <div className="ft-bar"><i /><i /><i /><span>{current.kicker}</span><b>{String(active + 1).padStart(2, "0")} / {String(TOUR_FEATURES.length).padStart(2, "0")}</b></div>
              <div className="ft-screen">
                {TOUR_FEATURES.map((feature, index) => (
                  <video key={feature.id} ref={element => { stage.current[index] = element; }} className={index === active ? "is-active" : ""}
                    src={clip(feature.id)} poster={near ? poster(feature.id) : undefined} muted playsInline loop preload="none" tabIndex={-1} />
                ))}
              </div>
              <div className="ft-progress"><i style={{ transform: `scaleX(${progress})` }} /></div>
            </div>
            <div className="ft-chips">
              {TOUR_FEATURES.map((feature, index) => (
                <button key={feature.id} type="button" tabIndex={-1} className={index === active ? "is-active" : ""} onClick={() => goTo(index)}>{feature.kicker}</button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
