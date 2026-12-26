"use strict";

// The first layout and ready-to-show may arrive in either order. Once displayed,
// subsequent renderer size reports must respect a user's minimize or hide action.
function initialDisplay(win, platform = process.platform) {
  let shown = false;
  win.once("show", () => { shown = true; });
  function showOnce() {
    if (shown || win.isDestroyed() || win.isMinimized() || win.isVisible()) return;
    shown = true;
    if (platform === "win32" && !win.isFocusable()) win.showInactive();
    else win.show();
  }
  win.once("ready-to-show", showOnce);
  return showOnce;
}

// During blur the native focus query may still describe the previous state.
function syncFocusability(win, desktop, { platform = process.platform, lostFocus = false } = {}) {
  if (platform !== "win32" || !win || win.isDestroyed()) return;
  const focusable = !desktop || (!lostFocus && win.isFocused());
  if (win.isFocusable() !== focusable) win.setFocusable(focusable);
}

// Only an explicit open (e.g. a second launch) should restore a minimized window.
function activateWindow(win, { control = false, platform = process.platform } = {}) {
  if (!win || win.isDestroyed()) return;
  if (control && (win.isMinimized() || !win.isVisible())) return;
  if (platform === "win32" && !win.isFocusable()) win.setFocusable(true);
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  else if (!win.isFocused()) win.focus();
}

// On Windows, setFocusable(false) during a native activation transition can
// blur the destination window too. Let it settle and honor any new focus.
function watchKeyboardExit(win, onDesktop, platform = process.platform) {
  if (platform !== "win32") return;
  let pending;
  const cancel = () => clearTimeout(pending);
  const reset = (lostFocus) => {
    cancel();
    if (!win.isDestroyed()) syncFocusability(win, onDesktop(), { platform, lostFocus });
  };
  win.on("blur", () => {
    cancel();
    pending = setTimeout(() => reset(false), 120);
  });
  win.on("focus", cancel);
  win.on("closed", cancel);
  win.on("hide", () => reset(true));
  win.on("minimize", () => reset(true));
}

module.exports = { initialDisplay, activateWindow, syncFocusability, watchKeyboardExit };
