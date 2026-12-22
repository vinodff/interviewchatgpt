"use strict";

// Maps the practice-test window's own OS-level events to the same ProctorSignal vocabulary the page's
// browser-based check already uses (frontend/lib/practice-test.ts: blur, focus, hidden, visible,
// fullscreen-exit, fullscreen-enter). These come from the window manager, not the page's script, so a
// candidate who opened DevTools to spoof document.hasFocus()/visibilityState/fullscreenElement still
// can't fake them — and DevTools is disabled in this window anyway (see practice-test-window.js).

const NATIVE_SIGNAL = Object.freeze({
  focus: "focus",
  blur: "blur",
  minimize: "hidden",
  hide: "hidden",
  restore: "visible",
  show: "visible",
  "enter-full-screen": "fullscreen-enter",
  "leave-full-screen": "fullscreen-exit",
});

/** The ProctorSignal for a native BrowserWindow event, or null for events this proctor ignores. */
function nativeProctorSignal(event) {
  return Object.hasOwn(NATIVE_SIGNAL, event) ? NATIVE_SIGNAL[event] : null;
}

module.exports = { NATIVE_SIGNAL, nativeProctorSignal };
