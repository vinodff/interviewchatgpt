"use client";
import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * The preview plays on its own: the app window opens, a pointer glides to Start session and
 * clicks it. All times are from the moment the preview is in view.
 */
export const AUTOPLAY = {
  openMs: 400,
  pointerMs: 1400,
  /** How long the pointer takes to reach the button (matches dw-pointer in desktop-demo.css). */
  glideMs: 1500,
  /** When, during the glide, the button looks pressed. */
  pressMs: 1150,
} as const;

export type PointerTarget = { x: number; y: number };
type Options = {
  /** True while the preview may play on its own. Turning false cancels; turning true again starts over. */
  armed: boolean;
  /** The design canvas the pointer moves in (scaled with CSS). */
  canvas: RefObject<HTMLDivElement | null>;
  onOpen: () => void;
  onStart: () => void;
};

/** Where the pointer clicks Start session, in canvas (unscaled) pixels. */
function startButtonTarget(canvas: HTMLDivElement | null): PointerTarget | null {
  const button = canvas?.querySelector<HTMLElement>(".dw-card .iwd-choice:not(.iwd-choice-dark)");
  if (!canvas || !button || !canvas.offsetWidth) return null;
  const frame = canvas.getBoundingClientRect();
  const scale = frame.width / canvas.offsetWidth;
  const box = button.getBoundingClientRect();
  return { x: (box.left + box.width * 0.62 - frame.left) / scale, y: (box.top + box.height * 0.6 - frame.top) / scale };
}

export function useAutoplay({ armed, canvas, onOpen, onStart }: Options) {
  const [pointer, setPointer] = useState<PointerTarget | null>(null);
  const [pressing, setPressing] = useState(false);
  const callbacks = useRef({ onOpen, onStart });
  useEffect(() => { callbacks.current = { onOpen, onStart }; });

  useEffect(() => {
    if (!armed) return;
    const timers: number[] = [];
    const at = (ms: number, run: () => void) => { timers.push(window.setTimeout(run, ms)); };
    at(0, () => { setPointer(null); setPressing(false); });
    at(AUTOPLAY.openMs, () => callbacks.current.onOpen());
    at(AUTOPLAY.pointerMs, () => setPointer(startButtonTarget(canvas.current)));
    at(AUTOPLAY.pointerMs + AUTOPLAY.pressMs, () => setPressing(true));
    at(AUTOPLAY.pointerMs + AUTOPLAY.glideMs, () => { setPressing(false); setPointer(null); callbacks.current.onStart(); });
    return () => timers.forEach(window.clearTimeout);
  }, [armed, canvas]);

  return { pointer: armed ? pointer : null, pressing: armed && pressing };
}
