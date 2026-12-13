import { describe, expect, it, vi } from "vitest";
import { addScreenPart, fitScreenParts, freshParts, MAX_SCREEN_PARTS, MAX_SCREEN_PARTS_BASE64, SCREEN_PART_TTL_MS, type ScreenShot } from "@/lib/screen-parts";

const shot = (fill: string, length = 400): ScreenShot => ({ image: fill.repeat(length / fill.length), mime: "image/jpeg" });

describe("adding the parts of a long question", () => {
  it("adds parts in order, up to the most one question may have", () => {
    let parts = addScreenPart([], shot("A"), 1000).parts;
    for (const fill of ["B", "C", "D", "E", "F", "G", "H", "I"]) parts = addScreenPart(parts, shot(fill), 2000).parts;
    expect(MAX_SCREEN_PARTS).toBe(8);
    expect(parts.map(part => part.image[0])).toEqual(["A", "B", "C", "D", "E", "F", "G", "H"]);
    expect(addScreenPart(parts, shot("J"), 3000).added).toBe(false);
  });

  it("does not add the same screen twice in a row (the user did not scroll)", () => {
    const first = addScreenPart([], shot("A"), 1000);
    const again = addScreenPart(first.parts, shot("A"), 1500);
    expect(again).toMatchObject({ added: false }); expect(again.parts).toHaveLength(1);
    expect(addScreenPart(again.parts, shot("B"), 1600).parts).toHaveLength(2);
  });

  it("leaves out parts from an earlier question", () => {
    const old = addScreenPart([], shot("A"), 0).parts;
    const later = SCREEN_PART_TTL_MS + 1;
    expect(freshParts(old, later)).toEqual([]);
    expect(addScreenPart(old, shot("B"), later).parts.map(part => part.image[0])).toEqual(["B"]);
  });
});

describe("fitting the parts into one request", () => {
  it("sends one screen as captured", async () => {
    const shrink = vi.fn();
    const big = shot("A", 3_800_000);
    expect(await fitScreenParts([big], shrink)).toEqual([big]);
    expect(shrink).not.toHaveBeenCalled();
  });

  it("re-encodes only the parts larger than their share, so all of them fit", async () => {
    const share = Math.floor(MAX_SCREEN_PARTS_BASE64 / 3);
    const shrink = vi.fn(async (_part: ScreenShot, max: number) => shot("S", Math.floor(max / 4) * 4 - 4));
    const fitted = await fitScreenParts([shot("A", 400), shot("B", share + 400), shot("C", 800)], shrink);
    expect(shrink).toHaveBeenCalledTimes(1); expect(shrink.mock.calls[0][1]).toBe(share);
    expect(fitted!.map(part => part.image[0])).toEqual(["A", "S", "C"]);
    expect(fitted!.reduce((sum, part) => sum + part.image.length, 0)).toBeLessThanOrEqual(MAX_SCREEN_PARTS_BASE64);
  });

  it("gives up when a part cannot be made small enough", async () => {
    expect(await fitScreenParts([shot("A", 400), shot("B", 2_000_000)], async () => null)).toBeNull();
    expect(await fitScreenParts([shot("A", 400), shot("B", 2_000_000)], async () => { throw new Error("no canvas"); })).toBeNull();
  });
});
