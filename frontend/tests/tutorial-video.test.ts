import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TutorialVideo } from "@/components/tutorial-video";
import { TUTORIAL_VIDEO, videoSeconds } from "@/lib/demo-video";

describe("the download page tutorial", () => {
  it("shows our poster first and embeds nothing until it is played", () => {
    const markup = renderToStaticMarkup(createElement(TutorialVideo));
    expect(markup).toContain('aria-label="Play the InterviewWin tutorial (9:44)"');
    expect(markup).not.toContain("<iframe");
  });
  it("has chapters in order, inside the video", () => {
    const starts = TUTORIAL_VIDEO.chapters.map(chapter => videoSeconds(chapter.at));
    expect(starts[0]).toBe(139);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(starts.at(-1)).toBeLessThan(videoSeconds(TUTORIAL_VIDEO.duration));
  });
});
