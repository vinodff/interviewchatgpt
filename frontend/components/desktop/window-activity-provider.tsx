"use client";
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import {
  getWindowActivityStore,
  type FullscreenActionResult,
  type WindowActivityState,
  type WindowActivityStore,
} from "@/lib/window-activity";

const WindowActivityContext = createContext<WindowActivityStore | null>(null);

export type WindowActivityValue = WindowActivityState & {
  enterFullscreen: () => Promise<FullscreenActionResult>;
  exitFullscreen: () => Promise<FullscreenActionResult>;
  toggleFullscreen: () => Promise<FullscreenActionResult>;
  clearFullscreenError: () => void;
  clearEvents: () => void;
};

/** Shares one ref-counted window activity store across a subtree; listeners detach on unmount. */
export function WindowActivityProvider({ store, children }: { store?: WindowActivityStore; children: ReactNode }) {
  const activeStore = useMemo(() => store ?? getWindowActivityStore(), [store]);
  return <WindowActivityContext.Provider value={activeStore}>{children}</WindowActivityContext.Provider>;
}

/** Subscribes to centralized focus, visibility, and fullscreen state without duplicate listeners. */
export function useWindowActivity(): WindowActivityValue {
  const store = useContext(WindowActivityContext) ?? getWindowActivityStore();
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  return useMemo(() => ({
    ...snapshot,
    enterFullscreen: store.enterFullscreen,
    exitFullscreen: store.exitFullscreen,
    toggleFullscreen: store.toggleFullscreen,
    clearFullscreenError: store.clearFullscreenError,
    clearEvents: store.clearEvents,
  }), [snapshot, store]);
}
