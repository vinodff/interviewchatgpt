"use strict";

// Keeps the overlay above every other window, including full-screen browsers, slideshows and meeting apps.
// Electron's default "floating" level sits below the Windows taskbar (and the macOS Dock), so anything
// full screen covered the overlay. "screen-saver" is the highest level, above both. A full-screen window
// activated later can still be stacked above it, so the overlay is raised again whenever it loses focus,
// is shown, and on a short timer. Raising never takes focus from the app the user is working in.

const TOP_LEVEL = "screen-saver";
const RAISE_EVERY_MS = 1000;

/** Raise the window to the top of the stack without focusing it. False when there is nothing to raise. */
function raise(win) {
  if (!win || win.isDestroyed() || !win.isVisible() || win.isMinimized()) return false;
  win.moveTop();
  return true;
}

/**
 * Put the window on the highest always-on-top level and keep it there until it closes.
 * @returns a function that stops re-raising it.
 */
function keepOnTop(win, { platform = process.platform, timers = { setInterval, clearInterval }, everyMs = RAISE_EVERY_MS } = {}) {
  win.setAlwaysOnTop(true, TOP_LEVEL);
  // macOS shows full-screen apps in their own Space; without this the overlay stays behind on the desktop.
  if (platform === "darwin") win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  const reraise = () => { raise(win); };
  win.on("blur", reraise);
  win.on("show", reraise);
  const timer = timers.setInterval(reraise, everyMs);
  const stop = () => timers.clearInterval(timer);
  win.once("closed", stop);
  return stop;
}

module.exports = { keepOnTop, raise, TOP_LEVEL, RAISE_EVERY_MS };
