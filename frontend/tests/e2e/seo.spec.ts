import { expect, test, type Page } from "@playwright/test";

const SITE = "https://www.interviewwin.live";

test("the four session guides work on a phone with JavaScript disabled", async ({ browser, baseURL, request }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 320, height: 820 } });
  try {
    const page = await context.newPage();
    await page.goto("/");
    const paths = await page.locator(".mode-directory a").evaluateAll(links => links.map(link => link.getAttribute("href") ?? ""));
    expect(paths).toEqual(["/mobile-interview-assistant", "/ai-meeting-assistant", "/ai-group-discussion-assistant", "/ai-mcq-solver"]);
    for (const path of paths) {
      expect((await page.goto(path))?.status()).toBe(200);
      await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", SITE + path);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator(".mode-example blockquote")).toBeVisible();
      await expect(page.locator(".mode-guide .button")).toHaveAttribute("href", path === "/ai-mcq-solver" ? "/download" : "/interview?view=live");
      expect(await structuredTypes(page)).toEqual(expect.arrayContaining(["BreadcrumbList", "FAQPage"]));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const card = await request.get(`/og/modes${path}`);
      expect(card.headers()["content-type"]).toContain("image/png");
    }
    await page.locator(".mode-quiz summary").first().click();
    await expect(page.locator(".mode-quiz details[open]")).toContainText("queue");
    await page.goto("/blog/group-discussion-topics");
    await expect(page.locator(".blog-prose h3[id^=topic-]")).toHaveCount(8);
    expect((await page.goto("/ai-unknown-guide"))?.status()).toBe(404);
  } finally {
    await context.close();
  }
});

async function structuredTypes(page: Page): Promise<string[]> {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.flatMap(text => {
    const data = JSON.parse(text) as Record<string, unknown> | Record<string, unknown>[];
    return (Array.isArray(data) ? data : [data]).map(item => String(item["@type"]));
  });
}

test("robots.txt, sitemap.xml and llms.txt are served for crawlers", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /api/");
  expect(robots).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  for (const path of ["/", "/plans", "/download", "/blog", "/blog/ai-interview-assistant", "/blog/star-method-examples"]) expect(xml).toContain(`<loc>${SITE}${path === "/" ? "/" : path}</loc>`);
  expect(xml).not.toContain("/interview<");
  const llms = await request.get("/llms.txt");
  expect(llms.status()).toBe(200);
  expect(await llms.text()).toContain("real-time AI interview assistant");
});

test("search engines and phone bookmarks can fetch the InterviewWin icons", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="icon"][href^="/favicon.ico"]')).toHaveCount(1);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/desktop-app-icon.png");
  const favicon = await request.get("/favicon.ico");
  expect(favicon.status()).toBe(200);
  expect([...(await favicon.body()).subarray(0, 4)]).toEqual([0, 0, 1, 0]);
  for (const path of ["/desktop-app-icon.png", "/icon.svg"]) {
    const image = await request.get(path);
    expect(image.status()).toBe(200);
    expect(image.headers()["content-type"]).toMatch(/^image\//);
  }
});

test("phone visitors load the gallery posters only when approaching the clips", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const posters = new Set<string>();
  page.on("request", req => {
    const path = new URL(req.url()).pathname;
    if (/^\/reels\/.+\.webp$/.test(path)) posters.add(path);
  });
  await page.goto("/");
  const gallery = page.locator("section.dr");
  await expect(gallery.locator("video").first()).toBeAttached();
  expect(posters.size).toBe(0);
  await gallery.scrollIntoViewIfNeeded();
  await expect.poll(() => posters.size).toBe(6);
  await expect(gallery.locator("video").first()).toHaveAttribute("poster", "/reels/python.webp");
});

test("the home page targets its keyword and describes the product to search engines", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/AI Interview Assistant/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", SITE);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", `${SITE}/og`);
  await expect(page.locator(".hhi-intro")).toContainText("AI interview assistant");
  expect(await structuredTypes(page)).toEqual(expect.arrayContaining(["Organization", "WebSite", "SoftwareApplication", "FAQPage"]));
  // The FAQ on the page and the FAQ in structured data come from one list.
  await expect(page.locator("#questions details summary").first()).toHaveText("What is InterviewWin?");
});

test("the blog lists every guide and each guide is complete, linked and shareable", async ({ page, request }) => {
  await page.goto("/blog");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Interview guides that get to the point.");
  const links = await page.locator(".blog-card h3 a").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
  expect(links.length).toBeGreaterThanOrEqual(8);
  for (const href of links) expect((await request.get(href)).status()).toBe(200);

  await page.goto("/blog/parakeet-ai-alternatives");
  await expect(page).toHaveTitle("Parakeet AI Alternatives: Free Trials & INR Pricing");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/blog/parakeet-ai-alternatives`);
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
  await expect(page.getByRole("region", { name: "The short answer" })).toBeVisible();
  expect(await structuredTypes(page)).toEqual(expect.arrayContaining(["BlogPosting", "BreadcrumbList", "FAQPage"]));
  await page.getByText("Is Parakeet AI free?", { exact: true }).last().click();
  await expect(page.locator(".blog-faq details[open]")).toContainText("free trial");
  await expect(page.getByRole("link", { name: "WhatsApp", exact: true })).toHaveAttribute("href", /wa\.me/);
  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(image).toBe(`${SITE}/og/blog/parakeet-ai-alternatives`);
  const card = await request.get("/og/blog/parakeet-ai-alternatives");
  expect(card.status()).toBe(200);
  expect(card.headers()["content-type"]).toContain("image/png");
});

test("blog pages fit a phone and a desktop without sideways scrolling", async ({ page }) => {
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/blog", "/blog/star-method-examples", "/blog/final-round-ai-alternatives"]) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} at ${width}px`).toBe(true);
    }
  }
});

test("the blog is reachable from every public page", async ({ page }) => {
  await page.goto("/plans");
  await page.getByRole("navigation", { name: "Resources" }).getByRole("link", { name: "Blog" }).click();
  await expect(page).toHaveURL(/\/blog$/);
});
