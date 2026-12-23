import { describe, expect, it, vi } from "vitest";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseNativeWindowActivity, type NativeWindowActivity } from "@/lib/desktop-bridge";
import {
  MAX_ACTIVITY_EVENTS,
  buildCompatibilityReport,
  buildPresenceLog,
  createWindowActivityStore,
  formatActivityTime,
} from "@/lib/window-activity";
import { WindowActivityProvider } from "@/components/desktop/window-activity-provider";
import { WindowActivityStatus } from "@/components/desktop/window-activity-status";
import { ActivityTestPage } from "@/components/activity-test/activity-test";

type Listener = EventListener;

function createFakeTarget() {
  const map = new Map<string, Set<Listener>>();
  const addCalls: string[] = [];
  const removeCalls: string[] = [];
  return {
    addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      const fn: Listener = typeof listener === "function" ? listener : event => listener.handleEvent(event);
      if (!map.has(type)) map.set(type, new Set());
      map.get(type)!.add(fn);
      addCalls.push(type);
    },
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      const fn: Listener = typeof listener === "function" ? listener : event => listener.handleEvent(event);
      map.get(type)?.delete(fn);
      removeCalls.push(type);
    },
    emit(type: string) {
      for (const fn of [...(map.get(type) ?? [])]) fn({ type } as Event);
    },
    count(type: string) {
      return map.get(type)?.size ?? 0;
    },
    totalAdds: () => addCalls.length,
    totalRemoves: () => removeCalls.length,
  };
}

function createFakeEnvironment(options: {
  hasFocus?: boolean;
  hidden?: boolean;
  visibilityState?: string;
  fullscreenEnabled?: boolean;
  requestFullscreen?: () => Promise<void> | void;
  exitFullscreen?: () => Promise<void> | void;
} = {}) {
  const win = createFakeTarget();
  const docTarget = createFakeTarget();
  let focused = options.hasFocus ?? true;
  let hidden = options.hidden ?? false;
  let visibilityState = options.visibilityState ?? (hidden ? "hidden" : "visible");
  let fullscreenElement: Element | null = null;
  const fakeElement = {} as Element;

  const doc = {
    addEventListener: docTarget.addEventListener,
    removeEventListener: docTarget.removeEventListener,
    hasFocus: () => focused,
    get hidden() { return hidden; },
    get visibilityState() { return visibilityState; },
    get fullscreenElement() { return fullscreenElement; },
    fullscreenEnabled: options.fullscreenEnabled ?? true,
    documentElement: {
      requestFullscreen: options.requestFullscreen ?? (async () => {
        fullscreenElement = fakeElement;
        docTarget.emit("fullscreenchange");
      }),
    },
    exitFullscreen: options.exitFullscreen ?? (async () => {
      fullscreenElement = null;
      docTarget.emit("fullscreenchange");
    }),
  };

  return {
    win,
    doc,
    docTarget,
    blur() {
      focused = false;
      win.emit("blur");
    },
    focus() {
      focused = true;
      win.emit("focus");
    },
    hide() {
      hidden = true;
      visibilityState = "hidden";
      docTarget.emit("visibilitychange");
    },
    show() {
      hidden = false;
      visibilityState = "visible";
      docTarget.emit("visibilitychange");
    },
    setFullscreen(on: boolean) {
      fullscreenElement = on ? fakeElement : null;
      docTarget.emit("fullscreenchange");
    },
  };
}

describe("window activity state manager", () => {
  it("tracks window blur and focus with timestamps and skips duplicate updates", () => {
    let clock = 1000;
    const env = createFakeEnvironment({ hasFocus: true });
    const store = createWindowActivityStore({ win: env.win, doc: env.doc, bridge: null, now: () => clock });
    const updates: boolean[] = [];
    const unsubscribe = store.subscribe(() => updates.push(store.getSnapshot().isWindowFocused));

    expect(store.getSnapshot().isWindowFocused).toBe(true);
    expect(store.getSnapshot().lastFocusChange).toBeNull();

    // Redundant focus while already focused does not notify or record a timestamp.
    env.focus();
    expect(updates).toEqual([]);
    expect(store.getSnapshot().lastFocusChange).toBeNull();

    // Scenario 1: window loses focus.
    clock = 1500;
    env.blur();
    env.blur();
    expect(updates).toEqual([false]);
    expect(store.getSnapshot().isWindowFocused).toBe(false);
    expect(store.getSnapshot().lastFocusChange).toBe(1500);

    // Scenario 2: window regains focus.
    clock = 2400;
    env.focus();
    expect(updates).toEqual([false, true]);
    expect(store.getSnapshot().isWindowFocused).toBe(true);
    expect(store.getSnapshot().lastFocusChange).toBe(2400);

    unsubscribe();
  });

  it("tracks page visibility using visibilityState and hidden without duplicate updates", () => {
    let clock = 3000;
    const env = createFakeEnvironment({ hidden: false, visibilityState: "visible" });
    const store = createWindowActivityStore({ win: env.win, doc: env.doc, bridge: null, now: () => clock });
    const changes: boolean[] = [];
    const unsubscribe = store.subscribe(() => changes.push(store.getSnapshot().isPageVisible));

    // Scenario 3: page becomes hidden.
    clock = 3200;
    env.hide();
    env.hide();
    expect(changes).toEqual([false]);
    expect(store.getSnapshot().isPageVisible).toBe(false);
    expect(store.getSnapshot().lastVisibilityChange).toBe(3200);

    // Scenario 4: page becomes visible again.
    clock = 4100;
    env.show();
    expect(changes).toEqual([false, true]);
    expect(store.getSnapshot().isPageVisible).toBe(true);
    expect(store.getSnapshot().lastVisibilityChange).toBe(4100);

    unsubscribe();
  });

  it("enters, exits, and toggles fullscreen and handles errors gracefully", async () => {
    const env = createFakeEnvironment();
    const store = createWindowActivityStore({ win: env.win, doc: env.doc, bridge: null });
    const unsubscribe = store.subscribe(() => undefined);

    // Scenario 5: enter fullscreen.
    const entered = await store.enterFullscreen();
    expect(entered).toEqual({ ok: true });
    expect(store.getSnapshot().isFullscreen).toBe(true);
    expect(store.getSnapshot().fullscreenError).toBeNull();

    // Scenario 6: exit fullscreen.
    const exited = await store.exitFullscreen();
    expect(exited).toEqual({ ok: true });
    expect(store.getSnapshot().isFullscreen).toBe(false);

    // Toggle enters then exits.
    await store.toggleFullscreen();
    expect(store.getSnapshot().isFullscreen).toBe(true);
    await store.toggleFullscreen();
    expect(store.getSnapshot().isFullscreen).toBe(false);

    unsubscribe();

    // Graceful failure when requestFullscreen rejects.
    const failingEnv = createFakeEnvironment({
      requestFullscreen: async () => { throw new Error("Fullscreen request blocked."); },
    });
    const failingStore = createWindowActivityStore({ win: failingEnv.win, doc: failingEnv.doc, bridge: null });
    const unsubFail = failingStore.subscribe(() => undefined);
    const result = await failingStore.enterFullscreen();
    expect(result).toEqual({ ok: false, error: "Fullscreen request blocked." });
    expect(failingStore.getSnapshot().isFullscreen).toBe(false);
    expect(failingStore.getSnapshot().fullscreenError).toBe("Fullscreen request blocked.");

    failingStore.clearFullscreenError();
    expect(failingStore.getSnapshot().fullscreenError).toBeNull();

    // Graceful failure when the API is disabled.
    const disabledEnv = createFakeEnvironment({ fullscreenEnabled: false });
    const disabledStore = createWindowActivityStore({ win: disabledEnv.win, doc: disabledEnv.doc, bridge: null });
    const unsubDisabled = disabledStore.subscribe(() => undefined);
    const disabledResult = await disabledStore.enterFullscreen();
    expect(disabledResult.ok).toBe(false);
    expect(disabledStore.getSnapshot().fullscreenSupported).toBe(false);

    unsubFail();
    unsubDisabled();
  });

  it("handles multiple subscribers and repeated start calls without duplicate listeners or leaks", () => {
    const env = createFakeEnvironment();
    const store = createWindowActivityStore({ win: env.win, doc: env.doc, bridge: null });
    const listenerA = vi.fn();
    const listenerB = vi.fn();

    // Scenario 7: multiple subscribers and repeated start() attach only once.
    const unsubA = store.subscribe(listenerA);
    const unsubB = store.subscribe(listenerB);
    store.start();
    store.start();

    expect(env.win.count("focus")).toBe(1);
    expect(env.win.count("blur")).toBe(1);
    expect(env.docTarget.count("visibilitychange")).toBe(1);
    expect(env.docTarget.count("fullscreenchange")).toBe(1);
    expect(env.docTarget.count("fullscreenerror")).toBe(1);

    env.blur();
    env.hide();
    env.setFullscreen(true);
    expect(listenerA).toHaveBeenCalledTimes(3);
    expect(listenerB).toHaveBeenCalledTimes(3);

    // Removing the first subscriber keeps listeners active for the second.
    unsubA();
    unsubA();
    expect(env.win.count("blur")).toBe(1);

    // Removing the last subscriber detaches every listener.
    unsubB();
    expect(env.win.count("focus")).toBe(0);
    expect(env.win.count("blur")).toBe(0);
    expect(env.docTarget.count("visibilitychange")).toBe(0);
    expect(env.docTarget.count("fullscreenchange")).toBe(0);
    expect(env.docTarget.count("fullscreenerror")).toBe(0);
    expect(env.win.totalAdds() + env.docTarget.totalAdds()).toBe(5);
    expect(env.win.totalRemoves() + env.docTarget.totalRemoves()).toBe(5);
  });

  it("tracks Electron native window activity separately and ignores stale responses after stop", async () => {
    const env = createFakeEnvironment();
    let emitNative: ((activity: NativeWindowActivity) => void) | null = null;
    let resolveInitial: ((activity: NativeWindowActivity) => void) | null = null;
    const unsubscribeNative = vi.fn();

    const bridge = {
      getWindowActivity: () => new Promise<NativeWindowActivity>(resolve => { resolveInitial = resolve; }),
      onWindowActivity: (listener: (activity: NativeWindowActivity) => void) => {
        emitNative = listener;
        return unsubscribeNative;
      },
    };

    const store = createWindowActivityStore({ win: env.win, doc: env.doc, bridge });
    const changes = vi.fn();
    const unsub = store.subscribe(changes);

    const nativeSnapshot: NativeWindowActivity = {
      isWindowFocused: false,
      isWindowVisible: true,
      isWindowFullscreen: false,
      lastFocusChange: 9000,
      lastVisibilityChange: null,
    };
    emitNative!(nativeSnapshot);
    expect(store.getSnapshot().nativeWindow).toEqual(nativeSnapshot);
    expect(store.getSnapshot().isWindowFocused).toBe(true); // renderer focus remains distinct
    expect(changes).toHaveBeenCalledTimes(1);

    // Identical native snapshot does not trigger duplicate notifications.
    resolveInitial!({ ...nativeSnapshot });
    await Promise.resolve();
    expect(changes).toHaveBeenCalledTimes(1);

    unsub();
    expect(unsubscribeNative).toHaveBeenCalledTimes(1);
  });

  it("validates IPC native window activity payloads strictly", () => {
    expect(parseNativeWindowActivity(null)).toBeNull();
    expect(parseNativeWindowActivity({ isWindowFocused: "yes", isWindowVisible: true, isWindowFullscreen: false })).toBeNull();
    expect(parseNativeWindowActivity({
      isWindowFocused: true,
      isWindowVisible: false,
      isWindowFullscreen: true,
      lastFocusChange: 1234,
      lastVisibilityChange: -5,
    })).toEqual({
      isWindowFocused: true,
      isWindowVisible: false,
      isWindowFullscreen: true,
      lastFocusChange: 1234,
      lastVisibilityChange: null,
    });
  });

  it("renders WindowActivityStatus with clear labels and Electron OS state", () => {
    const env = createFakeEnvironment({ hasFocus: true, hidden: false, visibilityState: "visible" });
    const bridge = {
      getWindowActivity: async () => null,
      onWindowActivity: () => () => undefined,
    };
    const store = createWindowActivityStore({ win: env.win, doc: env.doc, bridge });
    const providerProps = { store } as ComponentProps<typeof WindowActivityProvider>;
    const html = renderToStaticMarkup(
      createElement(WindowActivityProvider, providerProps, createElement(WindowActivityStatus)),
    );
    expect(html).toContain("Window activity");
    expect(html).toContain("Window Focus");
    expect(html).toContain("Active");
    expect(html).toContain("Application Visibility");
    expect(html).toContain("Visible");
    expect(html).toContain("Fullscreen");
    expect(html).toContain("Disabled");
    expect(html).toContain("Enter fullscreen");
    expect(html).toContain("Transitions (0)");
    expect(formatActivityTime(null)).toBe("");
    expect(formatActivityTime(new Date(2026, 0, 1, 9, 5, 3).getTime())).toBe("09:05:03");
  });

  it("records bounded deduplicated transition logs, builds reports, and renders the local test page", () => {
    let clock = 1000;
    const env = createFakeEnvironment({ hasFocus: true, hidden: false, visibilityState: "visible" });
    const store = createWindowActivityStore({ win: env.win, doc: env.doc, bridge: null, now: () => clock });
    const unsub = store.subscribe(() => undefined);

    env.focus(); // redundant: ignored
    expect(store.getSnapshot().events).toHaveLength(0);

    clock = 1100;
    env.blur();
    clock = 1350;
    env.hide();
    clock = 1600;
    env.setFullscreen(true);
    clock = 1800;
    env.focus();

    const events = store.getSnapshot().events;
    expect(events.map(item => item.name)).toEqual(["window.focus", "fullscreenchange", "visibilitychange", "window.blur"]);

    const report = buildCompatibilityReport(store.getSnapshot(), {
      environment: "browser",
      pageUrl: "http://127.0.0.1:3001/activity-test",
      generatedAt: 2000,
    });
    expect(report).toContain("# Window Activity Compatibility Test Report");
    expect(report).toContain("Standard browser");
    expect(report).toContain("`window.blur`");
    expect(report).toContain("+250 ms");
    expect(report).toContain("Browser vs Electron Compatibility");

    for (let i = 0; i < MAX_ACTIVITY_EVENTS + 10; i += 1) {
      clock += 10;
      if (i % 2 === 0) env.blur();
      else env.focus();
    }
    expect(store.getSnapshot().events.length).toBeLessThanOrEqual(MAX_ACTIVITY_EVENTS);

    store.clearEvents();
    expect(store.getSnapshot().events).toHaveLength(0);
    unsub();

    const pageHtml = renderToStaticMarkup(createElement(ActivityTestPage));
    expect(pageHtml).toContain("Window Activity Compatibility Test");
    expect(pageHtml).toContain("Browser vs Electron Event Comparison");
    expect(pageHtml).toContain("window.blur");
    expect(pageHtml).toContain("visibilitychange");
    expect(pageHtml).toContain("fullscreenchange");
  });

  it("records each presence signal exactly once per transition, even when the browser repeats an event", () => {
    const env = createFakeEnvironment();
    const store = createWindowActivityStore({ win: env.win, doc: env.doc, bridge: null, now: () => 1000 });
    const unsub = store.subscribe(() => undefined);

    env.blur(); env.blur();
    env.hide(); env.hide();
    env.show(); env.show();
    env.focus(); env.focus();

    expect(store.getSnapshot().signalCounts).toEqual({ window_blur: 1, window_focus: 1, tab_hidden: 1, tab_visible: 1 });
    const log = JSON.parse(buildPresenceLog(store.getSnapshot()));
    expect(log.truncated).toBe(false);
    expect(log.events.map((entry: { event: string }) => entry.event)).toEqual(["window_blur", "tab_hidden", "tab_visible", "window_focus"]);
    unsub();
  });

  it("keeps full counts and marks the log truncated once old entries are dropped", () => {
    const env = createFakeEnvironment();
    const store = createWindowActivityStore({ win: env.win, doc: env.doc, bridge: null });
    const unsub = store.subscribe(() => undefined);
    for (let i = 0; i < MAX_ACTIVITY_EVENTS; i += 1) { env.blur(); env.focus(); }

    expect(store.getSnapshot().signalCounts.window_blur).toBe(MAX_ACTIVITY_EVENTS);
    expect(JSON.parse(buildPresenceLog(store.getSnapshot())).truncated).toBe(true);
    store.clearEvents();
    expect(store.getSnapshot().signalCounts).toEqual({ window_blur: 0, window_focus: 0, tab_hidden: 0, tab_visible: 0 });
    unsub();
  });
});
