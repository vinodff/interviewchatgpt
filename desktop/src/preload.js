"use strict";

// The only surface the page gets from the desktop app: window control (including click-through),
// screen capture for Analyze, a user-picked code folder for Repo mode, Google sign-in hand-off and shortcuts. No Node access reaches the page. The main process also
// checks that every call comes from InterviewWin's own pages before acting on it.
const { contextBridge, ipcRenderer } = require("electron");

let scrollClick = false;
if (process.platform === "win32" && process.isMainFrame) {
  window.addEventListener("click", event => {
    if (event.isTrusted && event.target instanceof Element && event.target.closest("button[data-iw-scroll-start]")) {
      scrollClick = true;
      setTimeout(() => { scrollClick = false; }, 0);
    }
  }, true);
  // Resolve the actual control, including clicks on its icon or label. A button
  // opening an editor and a click inside that editor are separate interactions.
  const controls = [
    "button", "input", "textarea", "select", "a[href]", "label", "[contenteditable]",
    '[role="button"]', '[role="link"]', '[role="textbox"]', '[role="combobox"]',
  ].join(", ");
  const pointerInputs = new Set(["button", "submit", "reset", "image", "checkbox", "radio", "range"]);

  function needsActivation(target) {
    if (!(target instanceof Element)) return false;
    const closest = target.closest(controls);
    const control = closest instanceof HTMLLabelElement ? closest.control : closest;
    if (!control || control.matches('button, [role="button"]')) return false;
    if (control instanceof HTMLInputElement) return !pointerInputs.has(control.type);
    return control.isContentEditable || control.matches(
      'textarea, select, a[href], [role="link"], [role="textbox"], [role="combobox"]'
    );
  }

  window.addEventListener("pointerdown", (event) => {
    // Renderer focus can disagree with OS focus on first show. The main process
    // checks the native window state before activating it.
    if (!event.isTrusted || event.button !== 0 || !/^\/desktop\/?$/.test(location.pathname)) return;
    if (needsActivation(event.target)) ipcRenderer.send("win:activate-control");
  }, { passive: true });
}

function subscribe(channel, listener) {
  const handler = (_event, payload) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld("iwDesktop", {
  layout: (layout) => ipcRenderer.invoke("win:layout", layout),
  minimize: () => ipcRenderer.invoke("win:minimize"),
  /** Move the window by a drag step (the minimized bubble is dragged this way). */
  moveBy: (dx, dy) => ipcRenderer.invoke("win:move-by", Number(dx), Number(dy)),
  close: () => ipcRenderer.invoke("win:close"),
  /** Resolves to { registered, unavailable } shortcut names while live, else null. */
  setLive: (on, options) => ipcRenderer.invoke("live:set", Boolean(on), { shortcuts: !(options && options.shortcuts === false) }),
  /** Resolves to whether clicks now pass through the window (only possible while live). */
  setClickThrough: (on) => ipcRenderer.invoke("win:click-through", Boolean(on)),
  onWindowState: (listener) => subscribe("window:state", listener),
  getWindowActivity: () => ipcRenderer.invoke("win:activity"),
  onWindowActivity: (listener) => subscribe("window:activity", listener),
  captureScreen: (continuous) => ipcRenderer.invoke("screen:capture", continuous === true),
  pageWindows: () => ipcRenderer.invoke("screen:page-windows"),
  pageFrame: key => ipcRenderer.invoke("screen:page-frame", key),
  releasePage: () => ipcRenderer.invoke("screen:page-release"),
  ...(process.platform === "win32" ? { pageScroll(action) {
    if (action === "arm" && !scrollClick) return Promise.resolve(false);
    scrollClick = false;
    return ipcRenderer.invoke("screen:page-scroll", action);
  } } : {}),
  /** Repo mode: pick a code folder; resolves to its text files, null when cancelled, or { error }. */
  openRepo: () => ipcRenderer.invoke("repo:open"),
  /** Opens the proctored practice test in its own window (taskbar entry, no click-through, DevTools off). */
  openPracticeTest: () => ipcRenderer.invoke("practice-test:open"),
  openExternal: (url) => ipcRenderer.invoke("shell:open", String(url)),
  capabilities: () => ipcRenderer.invoke("app:capabilities"),
  retry: () => ipcRenderer.invoke("app:retry"),
  async signInWithGoogle() {
    const result = await ipcRenderer.invoke("auth:google");
    if (!result || !result.ok) throw new Error((result && result.message) || "Google sign-in couldn't start. Try again.");
  },
  /** Sign-in results. A session that finished before the page was listening is delivered on subscribe. */
  onAuth(listener) {
    const unsubscribe = subscribe("auth:event", (event) => {
      if (event && event.type === "session") ipcRenderer.invoke("auth:consumed").catch(() => {});
      listener(event);
    });
    ipcRenderer.invoke("auth:pending").then((event) => { if (event) listener(event); }).catch(() => {});
    return unsubscribe;
  },
  onShortcut: (listener) => subscribe("shortcut", listener),
});
