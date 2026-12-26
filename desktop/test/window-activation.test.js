"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { initialDisplay, activateWindow, syncFocusability, watchKeyboardExit } = require("../src/window-activation");

function windowStub(overrides = {}) {
  return Object.assign(new EventEmitter(), {
    calls: [], visible: false, focused: false, focusable: true, minimized: false,
    isDestroyed() { return false; },
    isVisible() { return this.visible; },
    isFocused() { return this.focused; },
    isFocusable() { return this.focusable; },
    isMinimized() { return this.minimized; },
    setFocusable(value) { this.calls.push(value ? "enable" : "disable"); this.focusable = value; },
    showInactive() { this.calls.push("inactive"); this.visible = true; this.emit("show"); },
    restore() { this.calls.push("restore"); this.minimized = false; this.visible = this.focused = true; },
    show() { this.calls.push("show"); this.visible = this.focused = true; this.emit("show"); },
    focus() { this.calls.push("focus"); this.focused = true; }
  }, overrides);
}

for (const first of ["layout", "ready-to-show", "explicit open"]) {
  test(first + " shows once, later layouts do not reopen the hidden app", () => {
    const win = windowStub();
    const layout = initialDisplay(win);
    if (first === "layout") layout();
    else if (first === "explicit open") activateWindow(win);
    else win.emit("ready-to-show");
    assert.deepEqual(win.calls, ["show"]);
    win.visible = win.focused = false;
    win.emit("ready-to-show");
    layout();
    layout();
    assert.deepEqual(win.calls, ["show"]);
  });
}

const control = { platform: "win32", control: true };
test("after blur, wait for Windows to settle and cancel stale resets on focus or close", async () => {
  const win = windowStub();
  const seen = [];
  watchKeyboardExit(win, () => { seen.push(true); return true; }, "win32");
  win.emit("blur");
  win.emit("focus");
  win.emit("blur");
  assert.equal(win.focusable, true);
  await new Promise(resolve => setTimeout(resolve, 180));
  assert.deepEqual(win.calls, ["disable"]);
  assert.equal(seen.length, 1);
  win.emit("blur");
  win.emit("closed");
  await new Promise(resolve => setTimeout(resolve, 180));
  assert.equal(seen.length, 1);
});

test("hiding the overlay still leaves keyboard mode immediately", () => {
  const win = windowStub({ focused: true });
  watchKeyboardExit(win, () => true, "win32");
  win.emit("blur");
  win.emit("hide");
  assert.deepEqual(win.calls, ["disable"]);
});

test("first text field press activates normally, repeated presses do not refocus", () => {
  const win = windowStub({ visible: true, focusable: false });
  activateWindow(win, control);
  assert.equal(win.focused, true);
  for (let i = 0; i < 10; i++) activateWindow(win, control);
  assert.deepEqual(win.calls, ["enable", "focus"]);
});

test("a Windows desktop window shows without activation even before navigation finishes", () => {
  const win = windowStub({ focusable: false });
  const layout = initialDisplay(win, "win32");
  win.emit("ready-to-show");
  layout();
  assert.deepEqual(win.calls, ["inactive"]);
  assert.equal(win.focused, false);
});

test("a native blur ends editing even if isFocused still reports the previous value", () => {
  const win = windowStub({ visible: true, focused: true });
  syncFocusability(win, true, { platform: "win32" });
  assert.deepEqual(win.calls, []);
  syncFocusability(win, true, { platform: "win32", lostFocus: true });
  assert.equal(win.focusable, false);
  win.focused = false;
  syncFocusability(win, true, { platform: "win32" });
  syncFocusability(win, false, { platform: "win32" });
  assert.deepEqual(win.calls, ["disable", "enable"]);
});

test("other platforms keep normal window activation", () => {
  const win = windowStub();
  syncFocusability(win, true, { platform: "darwin", lostFocus: true });
  initialDisplay(win, "darwin")();
  assert.deepEqual(win.calls, ["show"]);
});

test("a queued press cannot restore a minimized, hidden or closed window", () => {
  for (const state of [{ visible: true, minimized: true }, { visible: false }, { isDestroyed: () => true }]) {
    const win = windowStub(state);
    activateWindow(win, control);
    assert.deepEqual(win.calls, []);
  }
});

test("explicit reopen restores the window once even if restore already focused it", () => {
  const win = windowStub({ minimized: true });
  activateWindow(win);
  assert.deepEqual(win.calls, ["restore"]);
});
