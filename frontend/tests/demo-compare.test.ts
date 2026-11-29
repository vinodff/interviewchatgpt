import { describe, expect, it } from "vitest";
import { clampSplit, splitAfterKey, splitSweepAt, SPLIT_KEYS, SPLIT_SWEEP, type SplitStops } from "@/lib/demo-compare";

const stops: SplitStops = { rest: 33, peek: 86, labelRoom: 22 };

describe("clampSplit", () => {
  it("keeps the line on the preview", () => {
    expect(clampSplit(-5)).toBe(0);
    expect(clampSplit(42.5)).toBe(42.5);
    expect(clampSplit(120)).toBe(100);
    expect(clampSplit(Number.NaN)).toBe(0);
  });
});

describe("splitAfterKey", () => {
  it("moves the line in steps, pages and to either edge", () => {
    expect(splitAfterKey("ArrowRight", 33)).toBe(33 + SPLIT_KEYS.step);
    expect(splitAfterKey("ArrowUp", 33)).toBe(33 + SPLIT_KEYS.step);
    expect(splitAfterKey("ArrowLeft", 2)).toBe(0);
    expect(splitAfterKey("PageUp", 90)).toBe(100);
    expect(splitAfterKey("PageDown", 50)).toBe(50 - SPLIT_KEYS.page);
    expect(splitAfterKey("Home", 60)).toBe(0);
    expect(splitAfterKey("End", 60)).toBe(100);
  });

  it("leaves other keys alone", () => {
    expect(splitAfterKey("Enter", 33)).toBeNull();
    expect(splitAfterKey("a", 33)).toBeNull();
  });
});

describe("splitSweepAt", () => {
  const { outMs, holdMs, backMs } = SPLIT_SWEEP;

  it("glides out to peek, holds, and comes back to rest", () => {
    expect(splitSweepAt(0, stops)).toBe(stops.rest);
    expect(splitSweepAt(outMs / 2, stops)).toBeCloseTo((stops.rest + stops.peek) / 2);
    expect(splitSweepAt(outMs, stops)).toBe(stops.peek);
    expect(splitSweepAt(outMs + holdMs - 1, stops)).toBe(stops.peek);
    expect(splitSweepAt(outMs + holdMs + backMs / 2, stops)).toBeCloseTo((stops.rest + stops.peek) / 2);
    expect(splitSweepAt(outMs + holdMs + backMs, stops)).toBeNull();
  });

  it("only ever moves toward peek on the way out and toward rest on the way back", () => {
    const out = Array.from({ length: 14 }, (_, index) => splitSweepAt(index * outMs / 13, stops) ?? 0);
    const back = Array.from({ length: 12 }, (_, index) => splitSweepAt(outMs + holdMs + index * backMs / 12, stops) ?? 0);
    out.slice(1).forEach((value, index) => expect(value).toBeGreaterThanOrEqual(out[index]));
    back.slice(1).forEach((value, index) => expect(value).toBeLessThanOrEqual(back[index]));
    expect(Math.max(...out, ...back)).toBeLessThanOrEqual(stops.peek);
    expect(Math.min(...out, ...back)).toBeGreaterThanOrEqual(stops.rest);
  });
});
