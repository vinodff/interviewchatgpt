"use strict";

// A normal, resizable window for the proctored practice test — unlike the overlay window, it shows in
// the taskbar and in screen shares, is not always-on-top, and is not click-through. DevTools is
// disabled, so a candidate can't open the console and spoof document.hasFocus()/visibilityState/
// fullscreenElement; the window's own focus/blur/minimize/restore/fullscreen events are forwarded to
// the page as a second, independent signal (see practice-test-signals.js) that the page's own script
// cannot fake. Navigation stays inside the test; anything else goes to the system browser, same as the
// overlay window's own policy.

const path = require("node:path");
const { activateWindow } = require("./window-activation");
const { nativeProctorSignal } = require("./practice-test-signals");

const PRACTICE_TEST_PATH = "/practice-test";
const WATCHED_EVENTS = ["focus", "blur", "minimize", "restore", "hide", "show", "enter-full-screen", "leave-full-screen"];

/** Wire an already-created window: native signal forwarding plus the navigation policy. Exported for tests. */
function wireProctorWindow(win, { policy, openExternal }) {
  const send = (signal) => { if (!win.isDestroyed()) win.webContents.send("proctor:native-signal", signal); };
  for (const name of WATCHED_EVENTS) {
    win.on(name, () => { const signal = nativeProctorSignal(name); if (signal) send(signal); });
  }
  const contents = win.webContents;
  contents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: "deny" }; });
  contents.on("will-navigate", (event) => {
    if (policy.canNavigateInWindow(event.url)) return;
    event.preventDefault();
    openExternal(event.url);
  });
  contents.on("will-redirect", (event) => {
    if (!event.isMainFrame || policy.canNavigateInWindow(event.url)) return;
    event.preventDefault();
    openExternal(event.url);
  });
}

/**
 * @param {{ BrowserWindow: Function, ipcMain: unknown, appUrl: string, policy: unknown, openExternal: (url: string) => void, icon?: string }} deps
 * @returns {{ open(): void }} open() focuses the window if it is already up, else creates and loads it.
 */
function createPracticeTestController({ BrowserWindow, appUrl, policy, openExternal, icon }) {
  let win = null;

  function open() {
    if (win && !win.isDestroyed()) {
      activateWindow(win);
      return;
    }
    win = new BrowserWindow({
      width: 1180, height: 800, minWidth: 760, minHeight: 560,
      title: "Practice test \u00b7 proctored mode",
      icon,
      webPreferences: {
        preload: path.join(__dirname, "practice-test-preload.js"),
        contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: false,
      },
    });
    wireProctorWindow(win, { policy, openExternal });
    win.on("closed", () => { win = null; });
    win.loadURL(`${appUrl}${PRACTICE_TEST_PATH}`).catch(() => {});
  }

  return { open };
}

module.exports = { createPracticeTestController, wireProctorWindow, PRACTICE_TEST_PATH, WATCHED_EVENTS };
