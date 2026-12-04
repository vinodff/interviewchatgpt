"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { keepOnTop, raise, TOP_LEVEL } = require("../src/stay-on-top");

/** A stand-in for BrowserWindow that records the calls keepOnTop makes. */
function fakeWindow(state = {}) {
  const win = new EventEmitter();
  win.state = { destroyed: false, visible: true, minimized: false, ...state };
  win.calls = [];
  win.isDestroyed = () => win.state.destroyed;
  win.isVisible = () => win.state.visible;
  win.isMinimized = () => win.state.minimized;
  win.setAlwaysOnTop = (...args) => win.calls.push(["setAlwaysOnTop", ...args]);
  win.setVisibleOnAllWorkspaces = (...args) => win.calls.push(["setVisibleOnAllWorkspaces", ...args]);
  win.moveTop = () => win.calls.push(["moveTop"]);
  win.focus = () => win.calls.push(["focus"]);
  win.show = () => win.calls.push(["show"]);
  return win;
}
function fakeTimers() {
  const timers = { callbacks: new Map(), next: 1 };
  timers.setInterval = (callback, ms) => { const id = timers.next++; timers.callbacks.set(id, { callback, ms }); return id; };
  timers.clearInterval = (id) => { timers.callbacks.delete(id); };
  timers.tick = () => { for (const { callback } of timers.callbacks.values()) callback(); };
  return timers;
}
const raises = (win) => win.calls.filter(([name]) => name === "moveTop").length;

test("uses the level above the taskbar, not the default one below it", () => {
  const win = fakeWindow();
  keepOnTop(win, { platform: "win32", timers: fakeTimers() });
  assert.deepEqual(win.calls[0], ["setAlwaysOnTop", true, "screen-saver"]);
  assert.equal(TOP_LEVEL, "screen-saver");
});

test("shows over full-screen apps on macOS, which run in their own Space", () => {
  const mac = fakeWindow();
  keepOnTop(mac, { platform: "darwin", timers: fakeTimers() });
  assert.deepEqual(mac.calls[1], ["setVisibleOnAllWorkspaces", true, { visibleOnFullScreen: true }]);
  const windows = fakeWindow();
  keepOnTop(windows, { platform: "win32", timers: fakeTimers() });
  assert.equal(windows.calls.some(([name]) => name === "setVisibleOnAllWorkspaces"), false);
});

test("raises itself again when another app takes focus or goes full screen", () => {
  const win = fakeWindow(); const timers = fakeTimers();
  keepOnTop(win, { platform: "win32", timers });
  win.emit("blur"); assert.equal(raises(win), 1);
  timers.tick(); assert.equal(raises(win), 2);
  win.emit("show"); assert.equal(raises(win), 3);
});

test("never takes focus or shows a window the user hid or minimized", () => {
  const win = fakeWindow({ visible: false }); const timers = fakeTimers();
  keepOnTop(win, { platform: "win32", timers });
  timers.tick(); win.emit("blur");
  win.state.visible = true; win.state.minimized = true; timers.tick();
  assert.equal(raises(win), 0);
  assert.equal(win.calls.some(([name]) => name === "focus" || name === "show"), false);
});

test("stops when the window closes", () => {
  const win = fakeWindow(); const timers = fakeTimers();
  keepOnTop(win, { platform: "win32", timers });
  assert.equal(timers.callbacks.size, 1);
  win.emit("closed");
  assert.equal(timers.callbacks.size, 0);
});

test("raise ignores a destroyed window", () => {
  assert.equal(raise(fakeWindow({ destroyed: true })), false);
  assert.equal(raise(null), false);
  assert.equal(raise(fakeWindow()), true);
});
