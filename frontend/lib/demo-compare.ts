/**
 * The home page preview splits the call with a line: left of it, your screen as the interviewer
 * sees it (the app window is hidden from screen share); right of it, what you see. Positions are
 * percentages of the preview's width, from the left.
 */
export type SplitStops = {
  /** Where the line sits until the visitor moves it. */
  rest: number;
  /** How far it glides on its own, once per session, to show the window disappearing. */
  peek: number;
  /** A side narrower than this hides its label. */
  labelRoom: number;
};

export const SPLIT_KEYS = { step: 5, page: 20 } as const;
/** The glide: out to `peek`, a pause there, and back to `rest`. */
export const SPLIT_SWEEP = { outMs: 1300, holdMs: 1600, backMs: 1100 } as const;

export function clampSplit(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/** Where the line goes after a key press on it, or null for keys it leaves alone. */
export function splitAfterKey(key: string, value: number): number | null {
  switch (key) {
    case "ArrowLeft": case "ArrowDown": return clampSplit(value - SPLIT_KEYS.step);
    case "ArrowRight": case "ArrowUp": return clampSplit(value + SPLIT_KEYS.step);
    case "PageDown": return clampSplit(value - SPLIT_KEYS.page);
    case "PageUp": return clampSplit(value + SPLIT_KEYS.page);
    case "Home": return 0;
    case "End": return 100;
    default: return null;
  }
}

const easeInOut = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

/** Where the line is `elapsed` ms into the glide, or null once it is back at rest. */
export function splitSweepAt(elapsed: number, stops: SplitStops, sweep: typeof SPLIT_SWEEP = SPLIT_SWEEP): number | null {
  const { outMs, holdMs, backMs } = sweep;
  if (elapsed <= 0) return stops.rest;
  if (elapsed < outMs) return stops.rest + (stops.peek - stops.rest) * easeInOut(elapsed / outMs);
  if (elapsed < outMs + holdMs) return stops.peek;
  const back = elapsed - outMs - holdMs;
  if (back < backMs) return stops.peek + (stops.rest - stops.peek) * easeInOut(back / backMs);
  return null;
}
