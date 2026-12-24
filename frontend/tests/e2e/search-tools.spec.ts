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

test("mock interview kit keeps scores per question and shares a public link only", async ({ page, request }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: async (input: ShareData) => {
      sessionStorage.setItem("shared", JSON.stringify(input));
    } });
  });
  await page.setViewportSize({ width: 320, height: 860 });
  await page.goto("/blog/mock-interview-questions?test=private");
  const panel = page.getByRole("region", { name: "Mock interview scorecard" });
  const choice = panel.getByRole("combobox");
  await expect(choice.locator("option")).toHaveCount(10);
  await choice.selectOption("1");
  for (const [i, label] of ["Clear", "Partial", "Clear"].entries()) {
    await panel.getByRole("group").nth(i).getByRole("button", { name: new RegExp(label) }).click();
  }
  await expect(panel.getByRole("status")).toContainText("5 / 6");
  await expect(panel.getByRole("status")).toContainText("one concrete action");
  await choice.selectOption("0");
  await expect(panel.getByRole("status")).toContainText("Rate all");
  await choice.selectOption("1");
  await expect(panel.getByRole("status")).toContainText("5 / 6");
  await panel.getByRole("button", { name: "Share question" }).click();
  const shared = await page.evaluate(() => JSON.parse(sessionStorage.getItem("shared") ?? "{}"));
  expect(shared).toEqual({
    title: "InterviewWin mock interview",
    text: "What did you personally build in your final-year project?",
    url: new URL("/blog/mock-interview-questions#question-2", page.url()).href,
  });
  await expect(page.locator("#question-2")).toContainText(shared.text);
  await panel.getByRole("button", { name: "Reset this score" }).click();
  await expect(panel.getByRole("status")).toContainText("Rate all");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const pdf = await request.get("/interviewwin-mock-interview.pdf");
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await page.getByRole("link", { name: "Practise with InterviewWin", exact: true }).click();
  await expect(page).toHaveURL(/\/interview\?view=live&signup=1/);
  expect(await page.evaluate(() => sessionStorage.getItem("iw_guide_click"))).toContain("/blog/mock-interview-questions");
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
  for (const [slug, copy] of [["self-introduction-generator", "B.Com graduate"], ["cluely-vs-lockedin-ai", "₹897"], ["mock-interview-questions", "a teammate change your mind"]]) {
    await page.goto("/blog/" + slug);
    await expect(page.locator(".blog-prose")).toContainText(copy);
    await expect(page.locator(".practice-panel")).toBeHidden();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://www.interviewwin.live/blog/" + slug);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.close();
});
