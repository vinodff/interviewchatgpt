"use strict";

// Fits the transparent window around what the page draws: the setup card or the live overlay.
// Pure functions (no Electron) so they are unit-tested in test/window-layout.test.js.

const LIMITS = { minWidth: 40, maxWidth: 1400, minHeight: 40, maxHeight: 1200 };
/** At or below this width the page is showing its minimized bubble (a small round logo). */
const BUBBLE_MAX = 120;
/** One drag step of the bubble can move the window at most this far, in either direction. */
const MAX_STEP = 4000;
const TOP_MARGIN = 16;
const MODES = new Set(["card", "overlay"]);

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Accept only a well-formed size report from the page. */
function sanitizeLayout(input) {
  if (!input || typeof input !== "object" || !MODES.has(input.mode)) return null;
  const width = Number(input.width);
  const height = Number(input.height);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  return { mode: input.mode, width: Math.round(clamp(width, LIMITS.minWidth, LIMITS.maxWidth)), height: Math.round(clamp(height, LIMITS.minHeight, LIMITS.maxHeight)) };
}

/**
 * New window bounds for a layout report.
 * Switching between card and overlay moves the window to where the user last put that view
 * (`preferred`), else to the top centre of the screen; otherwise the window keeps its top-left
 * corner (where the user dragged it). Minimizing to the bubble and opening it again keep the right
 * edge instead, so the bubble sits where the minimize button was and the view opens back over it.
 * Either way it stays on screen.
 */
function fitBounds(layout, current, workArea, previousMode, preferred = null) {
  const width = Math.min(layout.width, workArea.width);
  const height = Math.min(layout.height, workArea.height);
  const recentre = layout.mode !== previousMode;
  const restore = recentre && preferred && Number.isFinite(preferred.x) && Number.isFinite(preferred.y);
  const bubble = !recentre && Number.isFinite(current.width) && (width <= BUBBLE_MAX || current.width <= BUBBLE_MAX);
  const x = restore ? preferred.x : recentre ? workArea.x + Math.round((workArea.width - width) / 2) : bubble ? current.x + current.width - width : current.x;
  const y = restore ? preferred.y : recentre ? workArea.y + TOP_MARGIN : current.y;
  return {
    x: clamp(x, workArea.x, workArea.x + workArea.width - width),
    y: clamp(y, workArea.y, workArea.y + workArea.height - height),
    width,
    height,
  };
}

/** A drag step for the bubble from the page: whole pixels, finite, and not absurdly large. Null if invalid. */
function sanitizeMove(dx, dy) {
  if (typeof dx !== "number" || typeof dy !== "number" || !Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  const step = { dx: Math.round(clamp(dx, -MAX_STEP, MAX_STEP)), dy: Math.round(clamp(dy, -MAX_STEP, MAX_STEP)) };
  return step.dx || step.dy ? step : null;
}

/** The window moved by a drag step, kept inside the work area of the display it is moving onto. */
function movedBounds(current, step, workArea) {
  const width = Math.min(current.width, workArea.width);
  const height = Math.min(current.height, workArea.height);
  return {
    x: clamp(current.x + step.dx, workArea.x, workArea.x + workArea.width - width),
    y: clamp(current.y + step.dy, workArea.y, workArea.y + workArea.height - height),
    width,
    height,
  };
}

module.exports = { sanitizeLayout, fitBounds, sanitizeMove, movedBounds, LIMITS, BUBBLE_MAX };
