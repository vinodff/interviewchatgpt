import { describe, expect, it } from "vitest";
import { isDesktopProctorWindow, onNativeProctorSignal } from "@/lib/desktop-proctor-bridge";

// This suite runs with vitest's "node" environment (vitest.config.ts), so `window` is undefined and
// every call here exercises the "no bridge" fallback — the same thing a normal browser tab sees.

describe("desktop proctor bridge outside the desktop practice-test window", () => {
  it("reports no bridge present", () => {
    expect(isDesktopProctorWindow()).toBe(false);
  });

  it("subscribing is a harmless no-op that still returns an unsubscribe function", () => {
    const calls: string[] = [];
    const unsubscribe = onNativeProctorSignal(signal => calls.push(signal));
    expect(typeof unsubscribe).toBe("function");
    expect(() => unsubscribe()).not.toThrow();
    expect(calls).toEqual([]);
  });
});
