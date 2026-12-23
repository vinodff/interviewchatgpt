"use strict";

// Tracks native Electron BrowserWindow focus, visibility, and fullscreen state in the main process.
// Renderer-side DOM events (window focus/blur, Page Visibility API, HTML Fullscreen API) remain
// separate in the page; this module reports OS-level window events over IPC when they change.

const WINDOW_ACTIVITY_CHANNEL = "window:activity";

function isAlive(win) {
  return Boolean(win && (typeof win.isDestroyed !== "function" || !win.isDestroyed()));
}

function readVisibility(win) {
  if (!isAlive(win)) return false;
  const visible = typeof win.isVisible === "function" ? Boolean(win.isVisible()) : true;
  const minimized = typeof win.isMinimized === "function" ? Boolean(win.isMinimized()) : false;
  return visible && !minimized;
}

function readNativeWindowActivity(win) {
  return {
    isWindowFocused: isAlive(win) && typeof win.isFocused === "function" ? Boolean(win.isFocused()) : false,
    isWindowVisible: readVisibility(win),
    isWindowFullscreen: isAlive(win) && typeof win.isFullScreen === "function" ? Boolean(win.isFullScreen()) : false,
    lastFocusChange: null,
    lastVisibilityChange: null,
  };
}

function sendActivity(win, snapshot) {
  if (!isAlive(win) || !win.webContents) return;
  if (typeof win.webContents.isDestroyed === "function" && win.webContents.isDestroyed()) return;
  win.webContents.send(WINDOW_ACTIVITY_CHANNEL, snapshot);
}

/**
 * Subscribe to native BrowserWindow lifecycle events and emit deduplicated snapshots.
 * @returns {{ getSnapshot: () => object, dispose: () => void }}
 */
function trackWindowActivity(win, { onChange = null, now = () => Date.now() } = {}) {
  let state = readNativeWindowActivity(win);
  let osFullscreen = state.isWindowFullscreen;
  let htmlFullscreen = false;
  let disposed = false;

  const getSnapshot = () => ({ ...state });

  const commit = (patch) => {
    if (disposed || !isAlive(win)) return;
    let changed = false;
    let next = state;
    const ensureNext = () => { if (next === state) next = { ...state }; };

    if (typeof patch.isWindowFocused === "boolean" && patch.isWindowFocused !== state.isWindowFocused) {
      ensureNext();
      next.isWindowFocused = patch.isWindowFocused;
      next.lastFocusChange = now();
      changed = true;
    }
    if (typeof patch.isWindowVisible === "boolean" && patch.isWindowVisible !== state.isWindowVisible) {
      ensureNext();
      next.isWindowVisible = patch.isWindowVisible;
      next.lastVisibilityChange = now();
      changed = true;
    }
    if (typeof patch.isWindowFullscreen === "boolean" && patch.isWindowFullscreen !== state.isWindowFullscreen) {
      ensureNext();
      next.isWindowFullscreen = patch.isWindowFullscreen;
      changed = true;
    }
    if (!changed) return;

    state = next;
    const snapshot = getSnapshot();
    if (typeof onChange === "function") onChange(snapshot);
    else sendActivity(win, snapshot);
  };

  const listeners = [
    ["focus", () => commit({ isWindowFocused: true })],
    ["blur", () => commit({ isWindowFocused: false })],
    ["show", () => commit({ isWindowVisible: readVisibility(win) })],
    ["restore", () => commit({ isWindowVisible: readVisibility(win) })],
    ["hide", () => commit({ isWindowVisible: false })],
    ["minimize", () => commit({ isWindowVisible: false })],
    ["enter-full-screen", () => { osFullscreen = true; commit({ isWindowFullscreen: true }); }],
    ["leave-full-screen", () => { osFullscreen = false; commit({ isWindowFullscreen: htmlFullscreen }); }],
    ["enter-html-full-screen", () => { htmlFullscreen = true; commit({ isWindowFullscreen: true }); }],
    ["leave-html-full-screen", () => { htmlFullscreen = false; commit({ isWindowFullscreen: osFullscreen }); }],
  ];

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (!win || typeof win.removeListener !== "function") return;
    for (const [eventName, handler] of listeners) win.removeListener(eventName, handler);
    win.removeListener("closed", dispose);
  };

  if (isAlive(win) && typeof win.on === "function") {
    for (const [eventName, handler] of listeners) win.on(eventName, handler);
    if (typeof win.once === "function") win.once("closed", dispose);
    else win.on("closed", dispose);
  }

  return { getSnapshot, dispose };
}

module.exports = { WINDOW_ACTIVITY_CHANNEL, readNativeWindowActivity, trackWindowActivity };
