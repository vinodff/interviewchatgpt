"use client";
import { useCallback, useRef, useState } from "react";

/** Share of a preview on screen: below VISIBLE its script pauses; from ENGAGED it may start on its own. */
export const VISIBLE = 0.15;
export const ENGAGED = 0.4;
/** Narrower than this (CSS px), a preview switches to its phone layout. */
export const COMPACT_BELOW_PX = 720;

type RefCallback = (element: HTMLDivElement | null) => void;

/** The width the stage has, from the moment it is laid out. */
export function useStageWidth(): [RefCallback, number] {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((element: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!element) return;
    observer.current = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.current.observe(element);
  }, []);
  return [ref, width];
}

/** How much of the preview is on screen, from 0 to 1. */
export function useVisibleShare(): [RefCallback, number] {
  const [share, setShare] = useState(0);
  const observer = useRef<IntersectionObserver | null>(null);
  const ref = useCallback((element: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!element) return;
    observer.current = new IntersectionObserver(([entry]) => setShare(entry.intersectionRatio), { threshold: [0, VISIBLE, ENGAGED] });
    observer.current.observe(element);
  }, []);
  return [ref, share];
}
