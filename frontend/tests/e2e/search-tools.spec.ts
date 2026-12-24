import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // Keep automated visits out of the site's visitor and advertising reports.
  await page.route(/connect\.facebook\.net|www\.facebook\.com\/tr|\/[^/]+\/(script\.js|view)(\?|$)/, route => route.abort());
});

test("a phone visitor can build, edit, time and practise an introduction without sending the text", async ({ page }) => {
  const marker = "practice-project-XT792";
  const sent: string[] = [];
  page.on("request", req => {
    if ((req.url() + (req.postData() ?? "")).includes(marker)) sent.push(req.url().split("?")[0]);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/blog/tell-me-about-yourself-answer");
  await page.getByRole("link", { name: "Build and time your own introduction for free" }).click();
  await expect(page).toHaveURL(/\/blog\/self-introduction-generator$/);
  const tool = page.getByRole("region", { name: "Introduction builder" });
  await tool.getByRole("button", { name: "Try an example" }).click();
  await tool.getByLabel(/What did you do/).fill("I built " + marker);
  await tool.getByRole("button", { name: "Build my answer" }).click();
  const draft = tool.getByLabel("Make it sound like you");
  await expect(draft).toHaveValue(/I built practice-project-XT792\./);
  await draft.fill("One two three four five");
  await tool.getByLabel("Speaking pace").selectOption("150");
  await expect(tool).toContainText("5 words · about 2 sec");
  await tool.getByRole("button", { name: "Start timer" }).click();
  await expect(tool.getByRole("timer")).not.toHaveText("0s");
  await tool.getByRole("button", { name: "Stop timer" }).click();
  await expect(tool.getByRole("link", { name: /Practise live/ })).toHaveAttribute("href", "/interview?view=live&signup=1");
  for (const label of ["Experienced", "Career change"]) {
    await tool.getByRole("button", { name: label }).click();
    await expect(draft).toHaveCount(0);
    await tool.getByRole("button", { name: "Try an example" }).click();
    await tool.getByRole("button", { name: "Build my answer" }).click();
    await expect(draft).toHaveValue(label === "Experienced" ? /^I work in/ : /^I started out/);
  }
  await tool.getByRole("button", { name: "Fresher" }).click();
  await expect(tool.getByLabel(/What did you do/)).toHaveValue("I built " + marker);
  await tool.getByRole("button", { name: "Clear fields" }).click();
  await tool.getByRole("button", { name: "Try an example" }).click();
  await tool.getByRole("button", { name: "Build my answer" }).click();
  await tool.getByRole("link", { name: /Practise live/ }).click();
  await expect(page).toHaveURL(/\/interview\?view=live&signup=1/);
  const stored = await page.evaluate(() => sessionStorage.getItem("iw_guide_click"));
  expect(JSON.parse(stored ?? "[]")).toEqual(["/blog/self-introduction-generator", expect.any(Number)]);
  expect(sent).toEqual([]);
});

test("comparison pages calculate spend and link to providers at phone and desktop sizes", async ({ page }) => {
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    for (const slug of ["cluely-vs-lockedin-ai", "final-round-ai-alternatives", "parakeet-ai-alternatives"]) {
      await page.goto("/blog/" + slug);
      const calc = page.getByRole("region", { name: "InterviewWin minute calculator" });
      await expect(calc.getByRole("status")).toContainText("₹897");
      await calc.getByLabel("Minutes available").fill("30");
      await expect(calc.getByRole("status")).toContainText("₹499");
      await calc.getByLabel("Calls").fill("0");
      await expect(calc.getByRole("status")).toContainText("Enter whole numbers");
      await expect(page.locator(".blog-table a[href^='https://']")).toHaveCount(4);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
});

test("the free guide and comparison remain readable without JavaScript", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport: { width: 320, height: 844 } });
  for (const [slug, copy] of [["self-introduction-generator", "B.Com graduate"], ["cluely-vs-lockedin-ai", "₹897"]]) {
    await page.goto("/blog/" + slug);
    await expect(page.locator(".blog-prose")).toContainText(copy);
    await expect(page.locator(".practice-panel")).toBeHidden();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://www.interviewwin.live/blog/" + slug);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.close();
});
