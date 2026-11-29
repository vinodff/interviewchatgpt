import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { backdropColumns, DEMO_REELS, loopOffset, reelIndex, reelProgress, reelProgressFor, ringCopies, ringItems, ringPlacement, type RingGeometry } from "@/lib/demo-reels";
import { initialsOf, ratingLabel, REVIEWS, starFills, type Review } from "@/lib/reviews";

const review = (name: string): Review => ({ name, role: "Engineer", rating: 5, text: "Helpful.", verified: true });

describe("the demo clips", () => {
  it("each has a clip and a poster in public/reels, and a unique slug", () => {
    expect(new Set(DEMO_REELS.map(reel => reel.slug)).size).toBe(DEMO_REELS.length);
    for (const reel of DEMO_REELS) {
      for (const file of [`${reel.slug}.mp4`, `${reel.slug}.webp`]) {
        expect(existsSync(fileURLToPath(new URL(`../public/reels/${file}`, import.meta.url)))).toBe(true);
      }
    }
  });
});

describe("the reviews", () => {
  it("are complete and rated from 1 to 5 (only real reviews belong here)", () => {
    for (const item of REVIEWS) {
      expect(item.name.trim()).not.toBe("");
      expect(item.text.trim()).not.toBe("");
      expect(item.rating).toBeGreaterThanOrEqual(1);
      expect(item.rating).toBeLessThanOrEqual(5);
    }
  });

  it("fill stars to the rating, halves included", () => {
    expect(starFills(5)).toEqual([1, 1, 1, 1, 1]);
    expect(starFills(4.5)).toEqual([1, 1, 1, 1, .5]);
    expect(starFills(0)).toEqual([0, 0, 0, 0, 0]);
    expect(starFills(9)).toEqual([1, 1, 1, 1, 1]);
    expect(starFills(Number.NaN)).toEqual([0, 0, 0, 0, 0]);
    expect(ratingLabel(4.5)).toBe("4.5");
    expect(ratingLabel(5)).toBe("5.0");
  });

  it("show initials for a reviewer without a photo", () => {
    expect(initialsOf("Priya Sharma")).toBe("PS");
    expect(initialsOf("  arjun  ")).toBe("A");
    expect(initialsOf("Ravi Kumar Rao")).toBe("RK");
  });
});

describe("ringItems", () => {
  it("is just the clips while there are no reviews", () => {
    expect(ringItems(DEMO_REELS, []).map(item => item.kind)).toEqual(DEMO_REELS.map(() => "reel"));
  });

  it("puts a text review after each clip while reviews last, and any left over at the end", () => {
    const reels = DEMO_REELS.slice(0, 2);
    expect(ringItems(reels, [review("A"), review("B"), review("C")]).map(item => item.kind)).toEqual(["reel", "review", "reel", "review", "review"]);
    expect(ringItems(reels, [review("A")]).map(item => item.kind)).toEqual(["reel", "review", "reel"]);
  });
});

describe("the looping gallery", () => {
  it("repeats its cards until the curve holds at least 12, at least twice", () => {
    expect(ringCopies(6)).toBe(2);
    expect(ringCopies(3)).toBe(4);
    expect(ringCopies(20)).toBe(2);
    expect(ringCopies(0)).toBe(0);
  });

  it("measures each card's distance from the focus the shorter way round", () => {
    expect(loopOffset(0, 0, 12)).toBe(0);
    expect(loopOffset(2, 0, 12)).toBe(2);
    expect(loopOffset(11, 0, 12)).toBe(-1);
    expect(loopOffset(6, 0, 12)).toBe(-6);
    expect(loopOffset(0, 5, 12)).toBe(-5);
    expect(loopOffset(7, 5.5, 12)).toBe(1.5);
  });

  it("keeps both sides of the focus full, wherever it is", () => {
    for (const position of [0, 2.5, 5]) {
      const offsets = Array.from({ length: 12 }, (_, index) => loopOffset(index, position, 12));
      expect(offsets.filter(offset => offset < 0).length).toBeGreaterThanOrEqual(5);
      expect(offsets.filter(offset => offset > 0).length).toBeGreaterThanOrEqual(5);
    }
  });
});

describe("backdropColumns", () => {
  it("deals questions into columns round-robin, as questions, never as reviews", () => {
    const columns = backdropColumns(["a", "b", "c", "d", "e"], [], 2);
    expect(columns.map(column => column.map(card => card.kind === "question" ? card.text : "?"))).toEqual([["a", "c", "e"], ["b", "d"]]);
    expect(columns.flat().every(card => card.kind === "question")).toBe(true);
  });

  it("mixes in real reviews when there are some, and stills of the clips when given", () => {
    const cards = backdropColumns(["a", "b"], [review("R")], 1)[0];
    expect(cards.map(card => card.kind)).toEqual(["review", "question", "question"]);
    expect(backdropColumns(["a"], [], 1, ["python", "java"])[0].map(card => card.kind)).toEqual(["question", "clip", "clip"]);
  });
});

describe("ringPlacement", () => {
  const geometry: RingGeometry = { radius: 1000, depth: 100, step: 16, fadeFrom: 50, fadeTo: 70 };

  it("turns cards after the focus to the right (negative angle) and before it to the left", () => {
    expect(ringPlacement(0, geometry)).toEqual({ angle: -0, opacity: 1 });
    expect(ringPlacement(2, geometry).angle).toBe(-32);
    expect(ringPlacement(-1.5, geometry).angle).toBe(24);
  });

  it("fades cards out toward the edge of the curve", () => {
    expect(ringPlacement(3, geometry).opacity).toBe(1);
    expect(ringPlacement(3.75, geometry).opacity).toBeCloseTo(.5);
    expect(ringPlacement(5, geometry).opacity).toBe(0);
  });
});

describe("reelProgress", () => {
  it("runs from 0 at the section's top to 1 when its end reaches the bottom of the screen", () => {
    expect(reelProgress(1000, 1000, 3000, 800)).toBe(0);
    expect(reelProgress(2100, 1000, 3000, 800)).toBe(0.5);
    expect(reelProgress(3200, 1000, 3000, 800)).toBe(1);
  });

  it("stays between 0 and 1, and is 0 when there is nothing to scroll", () => {
    expect(reelProgress(0, 1000, 3000, 800)).toBe(0);
    expect(reelProgress(9000, 1000, 3000, 800)).toBe(1);
    expect(reelProgress(1500, 1000, 600, 800)).toBe(0);
  });
});

describe("reelIndex and reelProgressFor", () => {
  it("picks the card nearest the middle", () => {
    expect(reelIndex(0, 7)).toBe(0);
    expect(reelIndex(0.5, 7)).toBe(3);
    expect(reelIndex(0.07, 7)).toBe(0);
    expect(reelIndex(0.09, 7)).toBe(1);
    expect(reelIndex(1, 7)).toBe(6);
  });

  it("stays in range for odd input", () => {
    expect(reelIndex(-1, 7)).toBe(0);
    expect(reelIndex(4, 7)).toBe(6);
    expect(reelIndex(Number.NaN, 7)).toBe(0);
    expect(reelIndex(0.6, 1)).toBe(0);
  });

  it("jumps to exactly the progress that focuses a card", () => {
    for (let index = 0; index < 7; index++) expect(reelIndex(reelProgressFor(index, 7), 7)).toBe(index);
    expect(reelProgressFor(3, 1)).toBe(0);
  });
});
