import { expect, test } from "@playwright/test";

for (const width of [360, 1366]) {
  test("video practice and transcript at " + width + "px", async ({ page }) => {
    await page.route(/connect\.facebook\.net|www\.facebook\.com\/tr|\/[^/]+\/(script\.js|view)(\?|$)/, route => route.abort());
    await page.setViewportSize({width, height: 850});
    await page.goto("/practice#telugu");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute("href", "https://www.interviewwin.live/practice");
    for (const id of ["excel", "telugu", "discussion"]) {
      const exercise = page.locator("article#" + id);
      const video = exercise.locator("video");
      await expect(video).toHaveAttribute("preload", "none");
      await expect(video).toHaveJSProperty("controls", true);
      await video.evaluate(async el => {
        const clip = el as HTMLVideoElement;
        clip.muted = true;
        await clip.play();
        clip.pause();
      });
      expect(await video.evaluate(el => (el as HTMLVideoElement).videoHeight)).toBe(1920);
      await exercise.locator("details summary").first().click();
      if (id === "telugu") await expect(exercise.locator("details").first()).toContainText(/[\u0c00-\u0c7f]/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    const first = page.locator("article#excel");
    await first.getByRole("button", {name: /start timer/i}).click();
    await expect(first.getByRole("button", {name: /pause/i})).toBeVisible();
    await first.getByRole("button", {name: /reset/i}).click();
    await expect(first.getByRole("button", {name: /start timer/i})).toBeVisible();
  });
}
