"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Pause, Play } from "lucide-react";
import { usePageVisible, useReducedMotion } from "@/components/desktop-demo/use-media";
import { loopOffset, reelIndex, reelProgress, reelProgressFor, ringCopies, ringItems, ringPlacement, type RingGeometry, type RingItem } from "@/lib/demo-reels";
import { ReelsBackdrop } from "./reels-backdrop";
import { ReviewCard, ReviewOverlay } from "./review-card";
import "./demo-reels.css";
import { FREE_MONTHLY_MINUTES, SIGNUP_HREF } from "@/lib/feature-tour";

/**
 * A curved, looping gallery of short clips (and customer reviews, once there are real ones) that turns
 * as the page scrolls: the section pins, the cards stand on the inside of a cylinder, and the one turning
 * into the middle plays, silent. Each card appears more than once, so the curve is always full; the
 * repeats are decoration. With reduced motion, or on a screen too short to pin (a phone on its side),
 * it is a flat row to swipe; with reduced motion a clip plays only when asked.
 */
const ITEMS = ringItems();
const UNIQUE = ITEMS.length;
const CARDS = Array.from({ length: UNIQUE * ringCopies(UNIQUE) }, (_, index) => ({ index, item: ITEMS[index % UNIQUE], repeat: index >= UNIQUE }));
/** The gallery must rest this long on a clip before it plays, so clips passed on the way are never fetched. */
const SETTLE_MS = 180;
/** A focus hand-off waiting for its card expires after this, so a later scroll cannot steal focus. */
const FOCUS_WAIT_MS = 2000;
const SHORT_VIEWPORT = "(max-height: 500px)";
const NARROW = "(max-width: 760px)";
/** Wide screens: a broad curve with several cards each side; phones: a tighter one, neighbours peeking in. */
const WIDE_RING: RingGeometry = { radius: 1100, depth: 120, step: 16, fadeFrom: 52, fadeTo: 76 };
const NARROW_RING: RingGeometry = { radius: 560, depth: 40, step: 30, fadeFrom: 40, fadeTo: 66 };

function subscribeShort(change: () => void) {
  const media = window.matchMedia(SHORT_VIEWPORT);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}

function itemName(item: RingItem): string {
  return item.kind === "reel" ? `the ${item.reel.topic} clip` : `the review by ${item.review.name}`;
}

export function DemoReels() {
  const section = useRef<HTMLElement>(null);
  const cards = useRef<(HTMLLIElement | null)[]>([]);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  /** A card whose controls should take keyboard focus once it is in focus (its own button unmounts). */
  const pendingFocus = useRef<number | null>(null);
  const pendingTimer = useRef(0);
  /** The card in focus, by its first appearance in the loop (repeats never take focus). */
  const [active, setActive] = useState(0);
  const [inView, setInView] = useState(false);
  const [loadPosters, setLoadPosters] = useState(false);
  /** The visitor's play or pause; null leaves it to the gallery (play in focus, unless reduced motion). */
  const [wantsPlay, setWantsPlay] = useState<boolean | null>(null);
  const reducedMotion = useReducedMotion();
  const shortViewport = useSyncExternalStore(subscribeShort, () => window.matchMedia(SHORT_VIEWPORT).matches, () => false);
  const pageVisible = usePageVisible();
  const pinned = !reducedMotion && !shortViewport;
  const playing = pageVisible && inView && (wantsPlay ?? !reducedMotion);
  const shown = pinned ? CARDS : CARDS.slice(0, UNIQUE);

  useEffect(() => {
    const element = section.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    // Video preload="none" still fetches every poster. Warm them once, shortly before the gallery arrives.
    const preview = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setLoadPosters(true);
      preview.disconnect();
    }, { rootMargin: "600px 0px" });
    preview.observe(element);
    observer.observe(element);
    return () => {
      preview.disconnect();
      observer.disconnect();
    };
  }, []);

  // Pinned: the page's scroll through the section turns the gallery and picks the card in focus.
  useEffect(() => {
    const element = section.current;
    if (!element || !pinned) return;
    const placed = cards.current;
    let frame = 0;
    const update = () => {
      frame = 0;
      const box = element.getBoundingClientRect();
      const progress = reelProgress(window.scrollY, box.top + window.scrollY, box.height, window.innerHeight);
      const geometry = window.matchMedia(NARROW).matches ? NARROW_RING : WIDE_RING;
      const position = progress * (UNIQUE - 1);
      element.style.setProperty("--p", progress.toFixed(4));
      placed.forEach((card, index) => {
        if (!card) return;
        const { angle, opacity } = ringPlacement(loopOffset(index, position, CARDS.length), geometry);
        card.style.transform = `translateZ(${geometry.radius - geometry.depth}px) rotateY(${angle.toFixed(2)}deg) translateZ(${-geometry.radius}px)`;
        card.style.opacity = opacity.toFixed(3);
        card.style.visibility = opacity < .01 ? "hidden" : "";
      });
      setActive(reelIndex(progress, UNIQUE));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      placed.forEach(card => { card?.style.removeProperty("transform"); card?.style.removeProperty("opacity"); card?.style.removeProperty("visibility"); });
      element.style.removeProperty("--p");
    };
  }, [pinned]);

  // Only the clip in focus plays, once the gallery has settled; one that leaves focus goes back to its start.
  useEffect(() => {
    videos.current.forEach((video, index) => {
      if (!video || (index === active && playing)) return;
      video.pause();
      if (index !== active && video.currentTime > 0) video.currentTime = 0;
    });
    const video = videos.current[active];
    if (!video || !playing) return;
    const timer = window.setTimeout(() => {
      video.play().catch((error: unknown) => {
        // Autoplay refused (e.g. a phone's battery saver): show Play, so a tap starts it.
        if (error instanceof DOMException && error.name === "NotAllowedError") setWantsPlay(false);
      });
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [active, playing]);

  // A card's own button unmounts when the card comes into focus, so its controls take the keyboard focus.
  useEffect(() => {
    if (pendingFocus.current === null || pendingFocus.current !== active) return;
    pendingFocus.current = null;
    cards.current[active]?.querySelector<HTMLElement>(".dr-controls button")?.focus({ preventScroll: true });
  }, [active]);
  useEffect(() => () => window.clearTimeout(pendingTimer.current), []);

  function requestFocus(index: number) {
    pendingFocus.current = index;
    window.clearTimeout(pendingTimer.current);
    pendingTimer.current = window.setTimeout(() => { pendingFocus.current = null; }, FOCUS_WAIT_MS);
  }
  /** Bring a card into focus: pinned, by scrolling the page to it; otherwise by scrolling the row (and playing a clip). */
  function focus(index: number, moveFocus: boolean) {
    const element = section.current;
    if (!element || index === active) return;
    if (moveFocus) requestFocus(index);
    if (!pinned) {
      setActive(index);
      setWantsPlay(ITEMS[index]?.kind === "reel");
      cards.current[index]?.scrollIntoView({ block: "nearest", inline: "center" });
      return;
    }
    const box = element.getBoundingClientRect();
    const travel = box.height - window.innerHeight;
    window.scrollTo({ top: box.top + window.scrollY + reelProgressFor(index, UNIQUE) * travel, behavior: reducedMotion ? "auto" : "smooth" });
  }
  /** Keyboard focus landing on a card off to the side turns the gallery to it, so the focused control is in view. */
  function followFocus(index: number) {
    if (pinned) focus(index, true);
  }

  return <section ref={section} className={`dr ${pinned ? "is-pinned" : "is-static"} ${inView ? "" : "is-idle"}`} style={{ "--stops": UNIQUE } as CSSProperties} aria-labelledby="dr-title">
    <div className="dr-stage">
      {loadPosters && <ReelsBackdrop />}
      <div className="landing-container dr-head">
        <p className="dr-kicker"><span className="dr-live" aria-hidden="true" /> In the interview room</p>
        <h2 id="dr-title">Watch it answer, <em>right on cue.</em></h2>
        <p>Short clips of InterviewWin on a phone beside the call: the answer is on screen as the question ends.</p>
      </div>
      <div className="dr-ring-stage">
        <ol className="dr-ring">
          {shown.map(({ index, item, repeat }) => <li key={index} ref={element => { cards.current[index] = element; }}
            className={`dr-card dr-card-${item.kind} ${index === active ? "is-active" : ""}`}
            aria-hidden={repeat || undefined} inert={repeat} onFocus={repeat ? undefined : () => followFocus(index)}>
            {item.kind === "reel" ? <div className="dr-frame">
              <video ref={element => { videos.current[index] = element; }} src={`/reels/${item.reel.slug}.mp4`} poster={loadPosters ? `/reels/${item.reel.slug}.webp` : undefined}
                muted loop playsInline preload="none" disablePictureInPicture aria-label={`Clip: ${item.reel.question}`} />
              <noscript><Image src={`/reels/${item.reel.slug}.webp`} alt="" unoptimized fill /></noscript>
              {item.reel.review && <ReviewOverlay review={item.reel.review} />}
              {index === active && <div className="dr-controls">
                <button type="button" onClick={() => setWantsPlay(!playing)} aria-label={playing ? "Pause clip" : "Play clip"}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
              </div>}
            </div> : <ReviewCard review={item.review} />}
            {index !== active && !repeat && <button type="button" className="dr-focus" onClick={() => focus(index, true)} aria-label={`Show ${itemName(item)}`} />}
          </li>)}
        </ol>
      </div>
      <div className="dr-progress">
        <span className="dr-count" aria-live="off">{String(active + 1).padStart(2, "0")} / {String(UNIQUE).padStart(2, "0")}</span>
        <span className="dr-dots">{ITEMS.map((item, index) => <button key={index} type="button" className={index === active ? "is-active" : ""}
          aria-label={`${index + 1}: ${itemName(item)}`} aria-current={index === active ? "true" : undefined} onClick={() => focus(index, false)} />)}</span>
        <Link href={SIGNUP_HREF} className="button button-primary dr-cta-button">Try it free <ArrowRight size={16} aria-hidden="true" /></Link>
        <span className="dr-free">{FREE_MONTHLY_MINUTES} free minutes · no card</span>
      </div>
    </div>
  </section>;
}
