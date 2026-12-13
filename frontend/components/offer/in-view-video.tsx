"use client";

import { useEffect, useRef } from "react";

/** A muted, looping clip that loads and plays only while it is on screen (still for reduced motion). */
export function InViewVideo({ src, poster }: { src: string; poster: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || !("IntersectionObserver" in window)) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !still) { video.preload = "auto"; video.play().catch(() => undefined); }
      else video.pause();
    }, { threshold: .4 });
    observer.observe(video);
    return () => observer.disconnect();
  }, []);
  return <video ref={ref} src={src} poster={poster} muted playsInline loop preload="none" />;
}
