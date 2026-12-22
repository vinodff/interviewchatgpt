/**
 * Typed access to the practice-test desktop window's preload bridge (window.iwProctor): native,
 * main-process-level focus/blur/minimize/restore/fullscreen signals. They come from the window
 * manager, not this page's own script, and that window disables DevTools, so there is no console a
 * candidate could use to spoof document.hasFocus()/visibilityState/fullscreenElement instead.
 * In a normal browser, or inside InterviewWin's overlay window, there is no such bridge: subscribing
 * is a harmless no-op, and the page falls back to its own browser-based checks alone.
 */
import type { ProctorSignal } from "./practice-test";

const PROCTOR_SIGNALS: readonly ProctorSignal[] = ["blur", "focus", "hidden", "visible", "fullscreen-exit", "fullscreen-enter"];

type RawProctorBridge = { onNativeSignal(listener: (signal: unknown) => void): () => void };

function raw(): RawProctorBridge | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as unknown as { iwProctor?: RawProctorBridge }).iwProctor;
  return candidate && typeof candidate.onNativeSignal === "function" ? candidate : null;
}

export function isDesktopProctorWindow(): boolean { return raw() !== null; }

/** Subscribes to native proctor signals; returns the unsubscribe function. A no-op outside the desktop practice-test window. */
export function onNativeProctorSignal(listener: (signal: ProctorSignal) => void): () => void {
  const bridge = raw();
  if (!bridge) return () => {};
  return bridge.onNativeSignal(value => {
    if (typeof value === "string" && (PROCTOR_SIGNALS as readonly string[]).includes(value)) listener(value as ProctorSignal);
  });
}
