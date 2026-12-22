"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { wireProctorWindow, PRACTICE_TEST_PATH, WATCHED_EVENTS } = require("../src/practice-test-window");

/** A stand-in for BrowserWindow that records what wireProctorWindow sends and listens for. */
function fakeWindow() {
  const win = new EventEmitter();
  win.destroyed = false;
  win.isDestroyed = () => win.destroyed;
  win.sent = [];
  const listeners = {};
  win.webContents = {
    openHandler: null,
    listeners,
    send: (channel, payload) => win.sent.push([channel, payload]),
    setWindowOpenHandler(handler) { win.webContents.openHandler = handler; },
    on(name, handler) { listeners[name] = handler; },
  };
  return win;
}
function fakePolicy(allowed) { return { canNavigateInWindow: (url) => allowed.includes(url) }; }
function fakeOpenExternal() {
  const opened = [];
  const openExternal = (url) => opened.push(url);
  openExternal.opened = opened;
  return openExternal;
}

test("forwards every watched native event as the signal the page's proctor understands", () => {
  const win = fakeWindow();
  wireProctorWindow(win, { policy: fakePolicy([]), openExternal: fakeOpenExternal() });
  const expected = {
    focus: "focus", blur: "blur", minimize: "hidden", hide: "hidden",
    restore: "visible", show: "visible", "enter-full-screen": "fullscreen-enter", "leave-full-screen": "fullscreen-exit",
  };
  assert.deepEqual(new Set(WATCHED_EVENTS), new Set(Object.keys(expected)));
  for (const [event, signal] of Object.entries(expected)) {
    win.sent.length = 0;
    win.emit(event);
    assert.deepEqual(win.sent, [["proctor:native-signal", signal]]);
  }
});

test("never sends once the window is destroyed", () => {
  const win = fakeWindow();
  wireProctorWindow(win, { policy: fakePolicy([]), openExternal: fakeOpenExternal() });
  win.destroyed = true;
  win.emit("blur");
  assert.deepEqual(win.sent, []);
});

test("lets the window navigate to its own pages and sends anything else to the browser", () => {
  const win = fakeWindow();
  const openExternal = fakeOpenExternal();
  wireProctorWindow(win, { policy: fakePolicy(["https://app.example/practice-test"]), openExternal });
  let prevented = false;
  win.webContents.listeners["will-navigate"]({ url: "https://app.example/practice-test", preventDefault: () => { prevented = true; } });
  assert.equal(prevented, false);
  win.webContents.listeners["will-navigate"]({ url: "https://evil.example/phish", preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(openExternal.opened, ["https://evil.example/phish"]);
});

test("ignores a disallowed redirect on a sub-frame, but sends one on the main frame to the browser", () => {
  const win = fakeWindow();
  const openExternal = fakeOpenExternal();
  wireProctorWindow(win, { policy: fakePolicy([]), openExternal });
  let prevented = false;
  win.webContents.listeners["will-redirect"]({ url: "https://evil.example", isMainFrame: false, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, false);
  win.webContents.listeners["will-redirect"]({ url: "https://evil.example", isMainFrame: true, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(openExternal.opened, ["https://evil.example"]);
});

test("denies every window.open and sends it to the system browser instead", () => {
  const win = fakeWindow();
  const openExternal = fakeOpenExternal();
  wireProctorWindow(win, { policy: fakePolicy([]), openExternal });
  const result = win.webContents.openHandler({ url: "https://example.com" });
  assert.deepEqual(result, { action: "deny" });
  assert.deepEqual(openExternal.opened, ["https://example.com"]);
});

test("PRACTICE_TEST_PATH is the page this window loads", () => {
  assert.equal(PRACTICE_TEST_PATH, "/practice-test");
});
