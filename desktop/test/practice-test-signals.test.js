"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { NATIVE_SIGNAL, nativeProctorSignal } = require("../src/practice-test-signals");

// Mirrors the ProctorSignal union in frontend/lib/practice-test.ts, so the native channel can feed
// the same state machine as the page's own browser-based checks.
const PROCTOR_SIGNALS = ["blur", "focus", "hidden", "visible", "fullscreen-exit", "fullscreen-enter"];

test("every mapped value is a signal the page's proctor state machine understands", () => {
  for (const signal of Object.values(NATIVE_SIGNAL)) assert.ok(PROCTOR_SIGNALS.includes(signal), signal);
});

test("maps focus and blur straight across", () => {
  assert.equal(nativeProctorSignal("focus"), "focus");
  assert.equal(nativeProctorSignal("blur"), "blur");
});

test("minimize and hide both count as the tab being hidden", () => {
  assert.equal(nativeProctorSignal("minimize"), "hidden");
  assert.equal(nativeProctorSignal("hide"), "hidden");
});

test("restore and show both count as the tab being visible again", () => {
  assert.equal(nativeProctorSignal("restore"), "visible");
  assert.equal(nativeProctorSignal("show"), "visible");
});

test("maps the OS fullscreen transitions", () => {
  assert.equal(nativeProctorSignal("enter-full-screen"), "fullscreen-enter");
  assert.equal(nativeProctorSignal("leave-full-screen"), "fullscreen-exit");
});

test("an event this proctor does not watch maps to null", () => {
  assert.equal(nativeProctorSignal("move"), null);
  assert.equal(nativeProctorSignal(""), null);
  assert.equal(nativeProctorSignal("constructor"), null); // not inherited from Object.prototype
});
