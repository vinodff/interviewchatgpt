"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { WINDOW_ACTIVITY_CHANNEL, readNativeWindowActivity, trackWindowActivity } = require("../src/window-activity");

function createFakeWindow(initial = {}) {
  const win = new EventEmitter();
  const state = {
    focused: initial.focused ?? true,
    visible: initial.visible ?? true,
    minimized: initial.minimized ?? false,
    fullscreen: initial.fullscreen ?? false,
    destroyed: false,
    sent: [],
  };
  win.isFocused = () => state.focused;
  win.isVisible = () => state.visible;
  win.isMinimized = () => state.minimized;
  win.isFullScreen = () => state.fullscreen;
  win.isDestroyed = () => state.destroyed;
  win.webContents = {
    isDestroyed: () => state.destroyed,
    send: (channel, payload) => state.sent.push({ channel, payload }),
  };
  return { win, state };
}

test("reads the initial native BrowserWindow state", () => {
  const { win } = createFakeWindow({ focused: false, visible: true, minimized: false, fullscreen: false });
  assert.deepEqual(readNativeWindowActivity(win), {
    isWindowFocused: false,
    isWindowVisible: true,
    isWindowFullscreen: false,
    lastFocusChange: null,
    lastVisibilityChange: null,
  });
});

test("tracks focus/blur transitions with timestamps and skips duplicates", () => {
  let clock = 1000;
  const { win, state } = createFakeWindow({ focused: true });
  const tracker = trackWindowActivity(win, { now: () => clock });

  win.emit("focus");
  assert.equal(state.sent.length, 0);

  clock = 1250;
  state.focused = false;
  win.emit("blur");
  win.emit("blur");
  assert.equal(state.sent.length, 1);
  assert.equal(state.sent[0].channel, WINDOW_ACTIVITY_CHANNEL);
  assert.equal(state.sent[0].payload.isWindowFocused, false);
  assert.equal(state.sent[0].payload.lastFocusChange, 1250);

  clock = 2000;
  state.focused = true;
  win.emit("focus");
  assert.equal(state.sent.length, 2);
  assert.equal(state.sent[1].payload.isWindowFocused, true);
  assert.equal(state.sent[1].payload.lastFocusChange, 2000);
  tracker.dispose();
});

test("tracks visibility across hide, minimize, show, and restore without duplicate emissions", () => {
  let clock = 5000;
  const { win, state } = createFakeWindow({ visible: true, minimized: false });
  const tracker = trackWindowActivity(win, { now: () => clock });

  state.minimized = true;
  win.emit("minimize");
  state.visible = false;
  win.emit("hide");
  assert.equal(state.sent.length, 1);
  assert.equal(state.sent[0].payload.isWindowVisible, false);
  assert.equal(state.sent[0].payload.lastVisibilityChange, 5000);

  // Restoring while still hidden must not mark the window visible.
  clock = 5500;
  state.minimized = false;
  win.emit("restore");
  assert.equal(state.sent.length, 1);

  clock = 6000;
  state.visible = true;
  win.emit("show");
  win.emit("show");
  assert.equal(state.sent.length, 2);
  assert.equal(state.sent[1].payload.isWindowVisible, true);
  assert.equal(state.sent[1].payload.lastVisibilityChange, 6000);
  tracker.dispose();
});

test("combines native OS fullscreen and HTML fullscreen events cleanly", () => {
  const { win, state } = createFakeWindow({ fullscreen: false });
  const tracker = trackWindowActivity(win);

  win.emit("enter-html-full-screen");
  assert.equal(tracker.getSnapshot().isWindowFullscreen, true);
  win.emit("enter-full-screen");
  assert.equal(state.sent.length, 1);

  win.emit("leave-full-screen");
  assert.equal(tracker.getSnapshot().isWindowFullscreen, true);
  win.emit("leave-html-full-screen");
  assert.equal(tracker.getSnapshot().isWindowFullscreen, false);
  assert.equal(state.sent.length, 2);
  tracker.dispose();
});

test("removes all listeners on dispose and closed, and ignores destroyed windows", () => {
  const { win, state } = createFakeWindow();
  const tracker = trackWindowActivity(win);

  win.emit("closed");
  win.emit("blur");
  assert.equal(state.sent.length, 0);
  assert.equal(win.listenerCount("focus"), 0);
  assert.equal(win.listenerCount("blur"), 0);
  assert.equal(win.listenerCount("show"), 0);
  assert.equal(win.listenerCount("hide"), 0);
  assert.equal(win.listenerCount("minimize"), 0);
  assert.equal(win.listenerCount("restore"), 0);
  assert.equal(win.listenerCount("enter-full-screen"), 0);
  assert.equal(win.listenerCount("leave-full-screen"), 0);
  assert.equal(win.listenerCount("enter-html-full-screen"), 0);
  assert.equal(win.listenerCount("leave-html-full-screen"), 0);

  // Calling dispose again is safe.
  tracker.dispose();

  const destroyed = createFakeWindow();
  const secondTracker = trackWindowActivity(destroyed.win);
  destroyed.state.destroyed = true;
  destroyed.win.emit("blur");
  assert.equal(destroyed.state.sent.length, 0);
  secondTracker.dispose();
});
