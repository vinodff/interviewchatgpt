"use client";
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { AudioLines, ChevronsLeftRight, Eye } from "lucide-react";
import { clampSplit, splitAfterKey, splitSweepAt, type SplitStops } from "@/lib/demo-compare";
import { useReducedMotion } from "./use-media";

/** From here (percent), the whole preview is the interviewer's view. */
const FULLY_THEIRS = 99.5;

type Props = {
  stops: SplitStops;
  /** Changes when the line should glide across on its own, once (0: not yet). */
  sweep: number;
  /** The preview canvas. It clips the app's windows and notes to their side of the line with var(--dw-split). */
  children: ReactNode;
};

/**
 * A line across the preview that the visitor can drag: left of it, the screen as the interviewer
 * sees it (the app is hidden from screen share), right of it, what the visitor sees.
 * Moving the line re-renders only this component; the canvas passed as children is left alone.
 */
export function CompareSplit({ stops, sweep, children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);
  const helpId = useId();
  /** Where the visitor put the line; from then on it never moves on its own. */
  const [placed, setPlaced] = useState<number | null>(null);
  const [gliding, setGliding] = useState<number | null>(null);
  /** The last `sweep` that glided, so a layout change does not replay it. */
  const swept = useRef(0);
  const reducedMotion = useReducedMotion();
  const split = placed ?? gliding ?? stops.rest;

  useEffect(() => {
    if (!sweep || sweep === swept.current || placed !== null || reducedMotion) return;
    swept.current = sweep;
    let frame = 0;
    const started = performance.now();
    const step = (now: number) => {
      const value = splitSweepAt(now - started, stops);
      setGliding(value);
      if (value !== null) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); setGliding(null); };
  }, [sweep, placed, reducedMotion, stops]);

  function placeAt(clientX: number) {
    const box = root.current?.getBoundingClientRect();
    if (box?.width) setPlaced(clampSplit(((clientX - box.left) / box.width) * 100));
  }
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    dragging.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    placeAt(event.clientX);
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (dragging.current === event.pointerId) placeAt(event.clientX);
  }
  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (dragging.current === event.pointerId) dragging.current = null;
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = splitAfterKey(event.key, split);
    if (next === null) return;
    event.preventDefault();
    setPlaced(next);
  }

  const style = { "--dw-split": `${split}%` } as CSSProperties;
  const labelClass = (room: number) => `dw-side-label ${room < stops.labelRoom ? "is-hidden" : ""}`;
  // With the line all the way right, the app's controls are out of sight, so they also leave the tab order.
  return <div ref={root} className="dw-split" style={style} data-edge={split >= FULLY_THEIRS ? "interviewer" : undefined}>
    {children}
    <div className="dw-side dw-side-them" aria-hidden="true">
      <span className={labelClass(split)}><Eye size={13} />What the interviewer sees</span>
    </div>
    <div className="dw-side dw-side-you" aria-hidden="true">
      <span className={labelClass(100 - split)}><AudioLines size={13} />What you see</span>
    </div>
    <span className="dw-split-rule" aria-hidden="true" />
    <div className="dw-split-handle" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}>
      <div className="dw-split-knob" role="slider" tabIndex={0} aria-label="Compare what the interviewer sees with what you see" aria-describedby={helpId}
        aria-orientation="horizontal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split)} onKeyDown={onKeyDown}>
        <ChevronsLeftRight size={18} aria-hidden="true" />
      </div>
    </div>
    <p id={helpId} className="sr-only">Left of the line is your screen as the interviewer sees it when you share it: just the call. Right of the line is what you see, with InterviewWin&apos;s answers on top. The InterviewWin window is invisible on screen share, and answers appear instantly.</p>
  </div>;
}
