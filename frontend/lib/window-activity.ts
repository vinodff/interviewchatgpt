/**
 * Centralized renderer-process Window Activity and Visibility state manager.
 *
 * Distinguishes renderer DOM events (`window` focus/blur, Page Visibility API, HTML Fullscreen API)
 * from native Electron main-process BrowserWindow state (delivered through `desktopBridge`).
 */
import { desktopBridge, type DesktopBridge, type NativeWindowActivity } from "./desktop-bridge";

export type { NativeWindowActivity };

export type WindowActivityEventSource = "renderer" | "electron";

export type WindowActivityEventName =
  | "window.focus"
  | "window.blur"
  | "visibilitychange"
  | "fullscreenchange"
  | "fullscreenerror"
  | "native.focus"
  | "native.blur"
  | "native.show"
  | "native.hide"
  | "native.fullscreen";

/** The four presence signals a page can observe. Each is recorded once per real browser transition. */
export const PRESENCE_SIGNALS = ["window_blur", "window_focus", "tab_hidden", "tab_visible"] as const;
export type PresenceSignal = (typeof PRESENCE_SIGNALS)[number];
export type PresenceCounts = Readonly<Record<PresenceSignal, number>>;

export type WindowActivityEvent = {
  id: number;
  name: WindowActivityEventName;
  source: WindowActivityEventSource;
  timestamp: number;
  detail: string;
  /** Set on focus and visibility events only. */
  signal?: PresenceSignal;
};

export type WindowActivityState = {
  isWindowFocused: boolean;
  isPageVisible: boolean;
  isFullscreen: boolean;
  lastFocusChange: number | null;
  lastVisibilityChange: number | null;
  fullscreenError: string | null;
  fullscreenSupported: boolean;
  nativeWindow: NativeWindowActivity | null;
  events: readonly WindowActivityEvent[];
  /** Totals since the last clear. Unlike `events`, these are not capped. */
  signalCounts: PresenceCounts;
};

export const MAX_ACTIVITY_EVENTS = 50;

export type CompatibilityRow = {
  event: string;
  browser: string;
  electronRenderer: string;
  electronMain: string;
};

export const COMPATIBILITY_MATRIX: readonly CompatibilityRow[] = Object.freeze([
  {
    event: "window.blur",
    browser: "Fires when the browser tab/window loses OS or frame focus.",
    electronRenderer: "Fires when the BrowserWindow loses focus (e.g., switching back to the browser).",
    electronMain: "BrowserWindow emits native 'blur' (tracked separately under OS window state).",
  },
  {
    event: "window.focus",
    browser: "Fires when the browser tab/window regains focus.",
    electronRenderer: "Fires when the BrowserWindow gains keyboard focus.",
    electronMain: "BrowserWindow emits native 'focus'.",
  },
  {
    event: "visibilitychange",
    browser: "Fires on tab switch, minimize, or screen lock; updates document.hidden and document.visibilityState.",
    electronRenderer: "Fires when the window is minimized/hidden (with backgroundThrottling disabled on the overlay, JS keeps running).",
    electronMain: "BrowserWindow emits 'hide', 'minimize', 'show', and 'restore' (no DOM visibilityState).",
  },
  {
    event: "fullscreenchange",
    browser: "Fires on document.documentElement.requestFullscreen() / document.exitFullscreen() or Esc.",
    electronRenderer: "Uses HTML Fullscreen API; graceful error shown if blocked by window config (overlay uses fullscreenable: false).",
    electronMain: "Emits 'enter-full-screen' / 'leave-full-screen' (OS) and 'enter-html-full-screen' / 'leave-html-full-screen'.",
  },
]);

export type FullscreenActionResult = { ok: true } | { ok: false; error: string };

type EventTargetLike = {
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
};

type DocumentElementLike = {
  requestFullscreen?: () => Promise<void> | void;
};

type DocumentLike = EventTargetLike & {
  hasFocus?: () => boolean;
  hidden?: boolean;
  visibilityState?: string;
  fullscreenElement?: Element | null;
  fullscreenEnabled?: boolean;
  documentElement?: DocumentElementLike | null;
  exitFullscreen?: () => Promise<void> | void;
};

type WindowActivityBridge = Pick<DesktopBridge, "getWindowActivity" | "onWindowActivity">;

export type WindowActivityStoreOptions = {
  win?: EventTargetLike | null;
  doc?: DocumentLike | null;
  bridge?: WindowActivityBridge | null;
  now?: () => number;
};

export type WindowActivityStore = {
  getSnapshot(): WindowActivityState;
  getServerSnapshot(): WindowActivityState;
  subscribe(listener: () => void): () => void;
  start(): void;
  stop(): void;
  enterFullscreen(): Promise<FullscreenActionResult>;
  exitFullscreen(): Promise<FullscreenActionResult>;
  toggleFullscreen(): Promise<FullscreenActionResult>;
  clearFullscreenError(): void;
  clearEvents(): void;
};

const EMPTY_EVENTS: readonly WindowActivityEvent[] = Object.freeze([]);

const EMPTY_COUNTS: PresenceCounts = Object.freeze({ window_blur: 0, window_focus: 0, tab_hidden: 0, tab_visible: 0 });

function countSignals(counts: PresenceCounts, entries: readonly Pick<WindowActivityEvent, "signal">[]): PresenceCounts {
  return entries.reduce<PresenceCounts>(
    (total, { signal }) => (signal ? { ...total, [signal]: total[signal] + 1 } : total),
    counts,
  );
}

const SERVER_SNAPSHOT: WindowActivityState = Object.freeze({
  isWindowFocused: true,
  isPageVisible: true,
  isFullscreen: false,
  lastFocusChange: null,
  lastVisibilityChange: null,
  fullscreenError: null,
  fullscreenSupported: false,
  nativeWindow: null,
  events: EMPTY_EVENTS,
  signalCounts: EMPTY_COUNTS,
});

function readPageVisible(doc: DocumentLike): boolean {
  if (typeof doc.hidden === "boolean" && doc.hidden) return false;
  if (typeof doc.visibilityState === "string") return doc.visibilityState === "visible";
  return true;
}

function readFullscreenSupported(doc: DocumentLike | null): boolean {
  if (!doc) return false;
  if (doc.fullscreenEnabled === false) return false;
  return typeof doc.documentElement?.requestFullscreen === "function";
}

function readInitialState(doc: DocumentLike | null): WindowActivityState {
  if (!doc) return SERVER_SNAPSHOT;
  return {
    isWindowFocused: typeof doc.hasFocus === "function" ? Boolean(doc.hasFocus()) : true,
    isPageVisible: readPageVisible(doc),
    isFullscreen: Boolean(doc.fullscreenElement),
    lastFocusChange: null,
    lastVisibilityChange: null,
    fullscreenError: null,
    fullscreenSupported: readFullscreenSupported(doc),
    nativeWindow: null,
    events: EMPTY_EVENTS,
    signalCounts: EMPTY_COUNTS,
  };
}

function sameNativeActivity(a: NativeWindowActivity | null, b: NativeWindowActivity | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.isWindowFocused === b.isWindowFocused &&
    a.isWindowVisible === b.isWindowVisible &&
    a.isWindowFullscreen === b.isWindowFullscreen &&
    a.lastFocusChange === b.lastFocusChange &&
    a.lastVisibilityChange === b.lastVisibilityChange
  );
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim().slice(0, 200);
  return fallback;
}

export function formatActivityTime(timestamp: number | null): string {
  if (timestamp === null || !Number.isFinite(timestamp)) return "";
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function buildCompatibilityReport(
  state: WindowActivityState,
  options: { environment: "electron" | "browser"; userAgent?: string; pageUrl?: string; generatedAt?: number } ,
): string {
  const generated = new Date(options.generatedAt ?? Date.now()).toISOString();
  const envLabel = options.environment === "electron" ? "Electron desktop app" : "Standard browser";
  const lines: string[] = [
    "# Window Activity Compatibility Test Report",
    "",
    `- Generated: ${generated}`,
    `- Environment: ${envLabel}`,
  ];
  if (options.pageUrl) lines.push(`- Page URL: ${options.pageUrl}`);
  if (options.userAgent) lines.push(`- User agent: ${options.userAgent}`);
  lines.push(
    "",
    "## Current State",
    "",
    `- Window Focus: ${state.isWindowFocused ? "Active" : "Inactive"}${state.lastFocusChange !== null ? ` (last changed ${formatActivityTime(state.lastFocusChange)})` : ""}`,
    `- Application Visibility: ${state.isPageVisible ? "Visible" : "Hidden"}${state.lastVisibilityChange !== null ? ` (last changed ${formatActivityTime(state.lastVisibilityChange)})` : ""}`,
    `- Fullscreen: ${state.isFullscreen ? "Enabled" : "Disabled"} (supported: ${state.fullscreenSupported ? "Yes" : "No"})`,
  );
  if (state.nativeWindow) {
    lines.push(
      `- Electron OS Window: ${state.nativeWindow.isWindowFocused ? "Focused" : "Unfocused"} / ${state.nativeWindow.isWindowVisible ? "Visible" : "Hidden"} / ${state.nativeWindow.isWindowFullscreen ? "Fullscreen" : "Windowed"}`,
    );
  }
  lines.push("", "## Signal Counts", "", ...PRESENCE_SIGNALS.map(signal => `- \`${signal}\`: ${state.signalCounts[signal]}`));
  lines.push("", "## Recorded Event Transitions", "");
  if (!state.events.length) {
    lines.push("No state transitions recorded yet. Switch focus, hide/restore the page, or toggle fullscreen to capture events.");
  } else {
    const ordered = [...state.events].reverse();
    lines.push("| # | Time | Delta | Source | Event | Detail |");
    lines.push("| --- | --- | --- | --- | --- | --- |");
    ordered.forEach((event, index) => {
      const previous = index > 0 ? ordered[index - 1].timestamp : null;
      const delta = previous === null ? "—" : `+${Math.max(0, event.timestamp - previous)} ms`;
      lines.push(`| ${index + 1} | ${formatActivityTime(event.timestamp)} | ${delta} | ${event.source} | \`${event.signal ?? event.name}\` | ${event.detail} |`);
    });
  }
  lines.push(
    "",
    "## Browser vs Electron Compatibility",
    "",
    "| Event | Browser | Electron Renderer | Electron Main Process |",
    "| --- | --- | --- | --- |",
    ...COMPATIBILITY_MATRIX.map(row => `| \`${row.event}\` | ${row.browser} | ${row.electronRenderer} | ${row.electronMain} |`),
    "",
    "## Notes",
    "",
    "- This report reflects standard DOM and Electron window events observed on local pages only.",
    "- Switching focus to another native window normally fires `window.blur` on the previously active window and `window.focus` on the newly focused window.",
    "- The InterviewWin floating overlay keeps `fullscreenable: false` intentionally; fullscreen rejections are surfaced gracefully rather than changing overlay window behavior.",
    "- No third-party websites are modified or intercepted.",
    "",
  );
  return lines.join("\n");
}

/** Machine-readable log of the four presence signals, oldest first. `truncated` means older entries were dropped. */
export function buildPresenceLog(state: WindowActivityState, generatedAt: number = Date.now()): string {
  const entries = state.events
    .filter(event => event.signal !== undefined)
    .map(event => ({ event: event.signal, timestamp: new Date(event.timestamp).toISOString() }))
    .reverse();
  const total = PRESENCE_SIGNALS.reduce((sum, signal) => sum + state.signalCounts[signal], 0);
  return JSON.stringify({
    generatedAt: new Date(generatedAt).toISOString(),
    counts: state.signalCounts,
    truncated: total > entries.length,
    events: entries,
  }, null, 2);
}

export function createWindowActivityStore(options: WindowActivityStoreOptions = {}): WindowActivityStore {
  const hasExplicitWindow = "win" in options;
  const hasExplicitDoc = "doc" in options;
  const hasExplicitBridge = "bridge" in options;
  const now = options.now ?? (() => Date.now());

  const getWin = (): EventTargetLike | null => hasExplicitWindow ? (options.win ?? null) : (typeof window === "undefined" ? null : window);
  const getDoc = (): DocumentLike | null => hasExplicitDoc ? (options.doc ?? null) : (typeof document === "undefined" ? null : document);
  const getBridge = (): WindowActivityBridge | null => hasExplicitBridge ? (options.bridge ?? null) : (typeof window === "undefined" ? null : desktopBridge());

  const listeners = new Set<() => void>();
  let state: WindowActivityState = readInitialState(getDoc());
  let attached = false;
  let generation = 0;
  let nextEventId = 1;
  let activeWin: EventTargetLike | null = null;
  let activeDoc: DocumentLike | null = null;
  let unsubscribeNative: (() => void) | null = null;

  const notify = () => {
    for (const listener of [...listeners]) listener();
  };

  const prependEvents = (current: readonly WindowActivityEvent[], additions: Omit<WindowActivityEvent, "id">[]) => {
    if (!additions.length) return current;
    const stamped = additions.map(entry => ({ ...entry, id: nextEventId++ })).reverse();
    return [...stamped, ...current].slice(0, MAX_ACTIVITY_EVENTS);
  };

  const commit = (patch: Partial<WindowActivityState>, eventEntries: Omit<WindowActivityEvent, "id">[] = []) => {
    let changed = false;
    const next: WindowActivityState = { ...state };
    const recorded: Omit<WindowActivityEvent, "id">[] = [];

    if (patch.isWindowFocused !== undefined && patch.isWindowFocused !== state.isWindowFocused) {
      next.isWindowFocused = patch.isWindowFocused;
      next.lastFocusChange = patch.lastFocusChange !== undefined ? patch.lastFocusChange : now();
      changed = true;
    }
    if (patch.isPageVisible !== undefined && patch.isPageVisible !== state.isPageVisible) {
      next.isPageVisible = patch.isPageVisible;
      next.lastVisibilityChange = patch.lastVisibilityChange !== undefined ? patch.lastVisibilityChange : now();
      changed = true;
    }
    if (patch.isFullscreen !== undefined && patch.isFullscreen !== state.isFullscreen) {
      next.isFullscreen = patch.isFullscreen;
      changed = true;
    }
    if (patch.fullscreenError !== undefined && patch.fullscreenError !== state.fullscreenError) {
      next.fullscreenError = patch.fullscreenError;
      changed = true;
    }
    if (patch.fullscreenSupported !== undefined && patch.fullscreenSupported !== state.fullscreenSupported) {
      next.fullscreenSupported = patch.fullscreenSupported;
      changed = true;
    }
    if (patch.nativeWindow !== undefined && !sameNativeActivity(patch.nativeWindow, state.nativeWindow)) {
      const previous = state.nativeWindow;
      const incoming = patch.nativeWindow;
      next.nativeWindow = incoming;
      changed = true;
      if (previous && incoming) {
        const ts = now();
        if (incoming.isWindowFocused !== previous.isWindowFocused) {
          recorded.push({
            name: incoming.isWindowFocused ? "native.focus" : "native.blur",
            source: "electron",
            timestamp: incoming.lastFocusChange ?? ts,
            detail: incoming.isWindowFocused ? "OS window focused" : "OS window blurred",
          });
        }
        if (incoming.isWindowVisible !== previous.isWindowVisible) {
          recorded.push({
            name: incoming.isWindowVisible ? "native.show" : "native.hide",
            source: "electron",
            timestamp: incoming.lastVisibilityChange ?? ts,
            detail: incoming.isWindowVisible ? "OS window visible" : "OS window hidden or minimized",
          });
        }
        if (incoming.isWindowFullscreen !== previous.isWindowFullscreen) {
          recorded.push({
            name: "native.fullscreen",
            source: "electron",
            timestamp: ts,
            detail: incoming.isWindowFullscreen ? "OS window fullscreen" : "OS window exited fullscreen",
          });
        }
      }
    }
    if (changed && eventEntries.length) recorded.push(...eventEntries);
    if (recorded.length) {
      next.events = prependEvents(state.events, recorded);
      next.signalCounts = countSignals(state.signalCounts, recorded);
    }

    if (!changed) return;
    state = next;
    notify();
  };

  const handleFocus = () => commit({ isWindowFocused: true }, [
    { name: "window.focus", source: "renderer", timestamp: now(), detail: "Focus -> Active", signal: "window_focus" },
  ]);
  const handleBlur = () => commit({ isWindowFocused: false }, [
    { name: "window.blur", source: "renderer", timestamp: now(), detail: "Focus -> Inactive", signal: "window_blur" },
  ]);
  const handleVisibilityChange = () => {
    const doc = activeDoc ?? getDoc();
    if (!doc) return;
    const visible = readPageVisible(doc);
    const visState = typeof doc.visibilityState === "string" ? doc.visibilityState : (visible ? "visible" : "hidden");
    commit({ isPageVisible: visible }, [
      { name: "visibilitychange", source: "renderer", timestamp: now(), detail: `Visibility -> ${visible ? "Visible" : "Hidden"} (${visState})`, signal: visible ? "tab_visible" : "tab_hidden" },
    ]);
  };
  const handleFullscreenChange = () => {
    const doc = activeDoc ?? getDoc();
    if (!doc) return;
    const enabled = Boolean(doc.fullscreenElement);
    commit(
      {
        isFullscreen: enabled,
        fullscreenSupported: readFullscreenSupported(doc),
        fullscreenError: null,
      },
      [{ name: "fullscreenchange", source: "renderer", timestamp: now(), detail: `Fullscreen -> ${enabled ? "Enabled" : "Disabled"}` }],
    );
  };
  const handleFullscreenError = () => {
    commit(
      { fullscreenError: "Fullscreen mode could not be toggled in this window." },
      [{ name: "fullscreenerror", source: "renderer", timestamp: now(), detail: "Fullscreen request failed" }],
    );
  };

  const syncFromEnvironment = () => {
    const doc = getDoc();
    if (!doc) return;
    // Sync current values on attach without fabricating change timestamps.
    const nextFocused = typeof doc.hasFocus === "function" ? Boolean(doc.hasFocus()) : state.isWindowFocused;
    const nextVisible = readPageVisible(doc);
    const nextFullscreen = Boolean(doc.fullscreenElement);
    const nextSupported = readFullscreenSupported(doc);
    if (
      nextFocused === state.isWindowFocused &&
      nextVisible === state.isPageVisible &&
      nextFullscreen === state.isFullscreen &&
      nextSupported === state.fullscreenSupported
    ) return;
    state = {
      ...state,
      isWindowFocused: nextFocused,
      isPageVisible: nextVisible,
      isFullscreen: nextFullscreen,
      fullscreenSupported: nextSupported,
    };
    notify();
  };

  const start = () => {
    if (attached) return;
    const win = getWin();
    const doc = getDoc();
    if (!win && !doc) return;

    attached = true;
    generation += 1;
    const currentGeneration = generation;
    activeWin = win;
    activeDoc = doc;
    syncFromEnvironment();

    if (win) {
      win.addEventListener("focus", handleFocus);
      win.addEventListener("blur", handleBlur);
    }
    if (doc) {
      doc.addEventListener("visibilitychange", handleVisibilityChange);
      doc.addEventListener("fullscreenchange", handleFullscreenChange);
      doc.addEventListener("fullscreenerror", handleFullscreenError);
    }

    const bridge = getBridge();
    if (bridge) {
      unsubscribeNative = bridge.onWindowActivity(activity => {
        if (!attached || generation !== currentGeneration) return;
        commit({ nativeWindow: activity });
      });
      void bridge.getWindowActivity().then(activity => {
        if (!attached || generation !== currentGeneration || !activity) return;
        commit({ nativeWindow: activity });
      }).catch(() => undefined);
    }
  };

  const stop = () => {
    if (!attached) return;
    attached = false;
    generation += 1;

    if (activeWin) {
      activeWin.removeEventListener("focus", handleFocus);
      activeWin.removeEventListener("blur", handleBlur);
      activeWin = null;
    }
    if (activeDoc) {
      activeDoc.removeEventListener("visibilitychange", handleVisibilityChange);
      activeDoc.removeEventListener("fullscreenchange", handleFullscreenChange);
      activeDoc.removeEventListener("fullscreenerror", handleFullscreenError);
      activeDoc = null;
    }
    if (unsubscribeNative) {
      unsubscribeNative();
      unsubscribeNative = null;
    }
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1) start();
    return () => {
      if (!listeners.delete(listener)) return;
      if (listeners.size === 0) stop();
    };
  };

  const enterFullscreen = async (): Promise<FullscreenActionResult> => {
    const doc = getDoc();
    const root = doc?.documentElement;
    if (!doc || !root || !readFullscreenSupported(doc) || typeof root.requestFullscreen !== "function") {
      const error = "Fullscreen mode is not supported or is disabled in this window.";
      commit({ fullscreenSupported: false, fullscreenError: error });
      return { ok: false, error };
    }
    if (doc.fullscreenElement) {
      commit({ isFullscreen: true, fullscreenError: null });
      return { ok: true };
    }
    try {
      await Promise.resolve(root.requestFullscreen());
      commit({ isFullscreen: Boolean(doc.fullscreenElement ?? true), fullscreenError: null });
      return { ok: true };
    } catch (caught) {
      const error = errorMessage(caught, "Fullscreen mode could not be enabled.");
      commit({ isFullscreen: Boolean(doc.fullscreenElement), fullscreenError: error });
      return { ok: false, error };
    }
  };

  const exitFullscreen = async (): Promise<FullscreenActionResult> => {
    const doc = getDoc();
    if (!doc || !doc.fullscreenElement) {
      commit({ isFullscreen: false, fullscreenError: null });
      return { ok: true };
    }
    if (typeof doc.exitFullscreen !== "function") {
      const error = "Exiting fullscreen is not supported in this window.";
      commit({ fullscreenError: error });
      return { ok: false, error };
    }
    try {
      await Promise.resolve(doc.exitFullscreen());
      commit({ isFullscreen: Boolean(doc.fullscreenElement), fullscreenError: null });
      return { ok: true };
    } catch (caught) {
      const error = errorMessage(caught, "Fullscreen mode could not be exited.");
      commit({ isFullscreen: Boolean(doc.fullscreenElement), fullscreenError: error });
      return { ok: false, error };
    }
  };

  const toggleFullscreen = async (): Promise<FullscreenActionResult> => {
    const doc = getDoc();
    if (doc?.fullscreenElement || state.isFullscreen) return exitFullscreen();
    return enterFullscreen();
  };

  const clearFullscreenError = () => {
    commit({ fullscreenError: null });
  };

  const clearEvents = () => {
    if (!state.events.length) return;
    state = { ...state, events: EMPTY_EVENTS, signalCounts: EMPTY_COUNTS };
    notify();
  };

  return {
    getSnapshot: () => state,
    getServerSnapshot: () => SERVER_SNAPSHOT,
    subscribe,
    start,
    stop,
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
    clearFullscreenError,
    clearEvents,
  };
}

let sharedStore: WindowActivityStore | null = null;

/** Shared singleton store for client components using the default browser and desktop bridge. */
export function getWindowActivityStore(): WindowActivityStore {
  if (!sharedStore) sharedStore = createWindowActivityStore();
  return sharedStore;
}
