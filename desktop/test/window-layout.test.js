"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fitBounds, movedBounds, sanitizeLayout, sanitizeMove, LIMITS } = require("../src/window-layout");

const workArea = { x: 0, y: 0, width: 1920, height: 1040 };

test("rejects malformed size reports from the page", () => {
  assert.equal(sanitizeLayout(null), null);
  assert.equal(sanitizeLayout({ mode: "fullscreen", width: 400, height: 300 }), null);
  assert.equal(sanitizeLayout({ mode: "card", width: "wide", height: 300 }), null);
  assert.equal(sanitizeLayout({ mode: "card", width: Infinity, height: 300 }), null);
});

test("clamps sizes so the page cannot make a huge or vanishing window", () => {
  assert.deepEqual(sanitizeLayout({ mode: "overlay", width: 99999, height: 1 }), { mode: "overlay", width: LIMITS.maxWidth, height: LIMITS.minHeight });
  assert.deepEqual(sanitizeLayout({ mode: "card", width: 484.4, height: 300.6 }), { mode: "card", width: 484, height: 301 });
});

test("centres the window at the top when switching between card and overlay", () => {
  const bounds = fitBounds({ mode: "overlay", width: 744, height: 500 }, { x: 50, y: 400, width: 484, height: 300 }, workArea, "card");
  assert.deepEqual(bounds, { x: 588, y: 16, width: 744, height: 500 });
});

test("switches views to the spot the user last put that view", () => {
  const bounds = fitBounds({ mode: "overlay", width: 744, height: 500 }, { x: 50, y: 400, width: 484, height: 300 }, workArea, "card", { x: 900, y: 500 });
  assert.deepEqual(bounds, { x: 900, y: 500, width: 744, height: 500 });
});

test("a remembered spot is still kept on screen", () => {
  const bounds = fitBounds({ mode: "overlay", width: 744, height: 500 }, { x: 0, y: 0, width: 1, height: 1 }, workArea, "card", { x: 1700, y: 900 });
  assert.deepEqual(bounds, { x: 1176, y: 540, width: 744, height: 500 });
});

test("ignores the remembered spot when only the size changes", () => {
  const bounds = fitBounds({ mode: "overlay", width: 800, height: 520 }, { x: 300, y: 200, width: 744, height: 500 }, workArea, "overlay", { x: 900, y: 500 });
  assert.deepEqual(bounds, { x: 300, y: 200, width: 800, height: 520 });
});

test("keeps the user's position when only the size changes", () => {
  const bounds = fitBounds({ mode: "overlay", width: 800, height: 520 }, { x: 300, y: 200, width: 744, height: 500 }, workArea, "overlay");
  assert.deepEqual(bounds, { x: 300, y: 200, width: 800, height: 520 });
});

test("pulls a grown window back on screen", () => {
  const bounds = fitBounds({ mode: "overlay", width: 900, height: 700 }, { x: 1500, y: 600, width: 600, height: 300 }, workArea, "overlay");
  assert.deepEqual(bounds, { x: 1020, y: 340, width: 900, height: 700 });
});

test("respects a work area that is offset (second monitor or a top taskbar)", () => {
  const bounds = fitBounds({ mode: "card", width: 484, height: 320 }, { x: 0, y: 0, width: 1, height: 1 }, { x: 1920, y: 40, width: 1280, height: 984 }, undefined);
  assert.deepEqual(bounds, { x: 2318, y: 56, width: 484, height: 320 });
});

test("allows a window as small as the minimized bubble", () => {
  assert.deepEqual(sanitizeLayout({ mode: "card", width: 56, height: 56 }), { mode: "card", width: 56, height: 56 });
  assert.deepEqual(sanitizeLayout({ mode: "card", width: 2, height: 2 }), { mode: "card", width: LIMITS.minWidth, height: LIMITS.minHeight });
});

test("minimizing to the bubble keeps the right edge, where the minimize button was", () => {
  const bounds = fitBounds({ mode: "overlay", width: 56, height: 56 }, { x: 300, y: 200, width: 744, height: 500 }, workArea, "overlay");
  assert.deepEqual(bounds, { x: 988, y: 200, width: 56, height: 56 });
});

test("opening the bubble again grows to the left from its right edge, and stays on screen", () => {
  assert.deepEqual(fitBounds({ mode: "overlay", width: 744, height: 500 }, { x: 988, y: 200, width: 56, height: 56 }, workArea, "overlay"), { x: 300, y: 200, width: 744, height: 500 });
  assert.deepEqual(fitBounds({ mode: "card", width: 460, height: 600 }, { x: 10, y: 10, width: 56, height: 56 }, workArea, "card"), { x: 0, y: 10, width: 460, height: 600 });
});

test("accepts only sane drag steps for the bubble", () => {
  assert.equal(sanitizeMove("10", 5), null);
  assert.equal(sanitizeMove(NaN, 5), null);
  assert.equal(sanitizeMove(0.2, -0.3), null);
  assert.deepEqual(sanitizeMove(12.6, -3.2), { dx: 13, dy: -3 });
  assert.deepEqual(sanitizeMove(1e9, -1e9), { dx: 4000, dy: -4000 });
});

test("a dragged bubble stays inside the screen", () => {
  const bubble = { x: 1850, y: 20, width: 56, height: 56 };
  assert.deepEqual(movedBounds(bubble, { dx: 40, dy: -50 }, workArea), { x: 1864, y: 0, width: 56, height: 56 });
  assert.deepEqual(movedBounds(bubble, { dx: -100, dy: 30 }, workArea), { x: 1750, y: 50, width: 56, height: 56 });
});
