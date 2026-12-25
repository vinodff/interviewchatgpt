import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { formatPostDate, getPost, postPath, posts, postsByCategory, relatedPosts } from "@/lib/blog";
import { homeFaq } from "@/lib/home-faq";
import { FREE_MONTHLY_MINUTES, PAID_PLANS } from "@/lib/plans";
import { absoluteUrl, articleJsonLd, breadcrumbJsonLd, CRAWL_DISALLOW, DEFAULT_DESCRIPTION, DEFAULT_OG_IMAGE, DEFAULT_TITLE, faqJsonLd, pageMetadata, postOgImage, serializeJsonLd, SITE_URL, softwareJsonLd } from "@/lib/seo";
import { sitePages } from "@/lib/site-content";
import { isSessionSlug, sessionGuides, sessionSlugs } from "@/lib/session-guides";
import { GET as readAssistantMap } from "@/app/llms.txt/route";

describe("absoluteUrl", () => {
  it("joins site paths onto the one public origin", () => {
    expect(absoluteUrl("/")).toBe(`${SITE_URL}/`);
    expect(absoluteUrl("/blog/star-method-examples")).toBe(`${SITE_URL}/blog/star-method-examples`);
  });
  it("drops trailing slashes so each page has one URL", () => {
    expect(absoluteUrl("/plans/")).toBe(`${SITE_URL}/plans`);
  });
  it("rejects paths that are not site-relative", () => {
    expect(() => absoluteUrl("plans")).toThrow();
  });
});

describe("serializeJsonLd", () => {
  it("escapes < so page text can never close the script tag", () => {
    const json = serializeJsonLd({ text: "</script><script>alert(1)</script>" });
    expect(json).not.toContain("</script>");
    expect(JSON.parse(json)).toEqual({ text: "</script><script>alert(1)</script>" });
  });
});

describe("pageMetadata", () => {
  it("gives each page its own canonical and og:url", () => {
    const metadata = pageMetadata({ title: "Help Center & FAQ", description: "d", path: "/help" });
    expect(metadata.alternates?.canonical).toBe("/help");
    expect(metadata.openGraph).toMatchObject({ url: "/help", siteName: "InterviewWin", title: "Help Center & FAQ | InterviewWin" });
    expect(metadata.title).toBe("Help Center & FAQ");
  });
  it("can opt out of the title template", () => {
    expect(pageMetadata({ title: "Exact", description: "d", path: "/x", absoluteTitle: true }).title).toEqual({ absolute: "Exact" });
  });
});

describe("site defaults", () => {
  it("lead with the primary keyword and fit in a search result", () => {
    expect(DEFAULT_TITLE.toLowerCase()).toContain("ai interview assistant");
    expect(DEFAULT_TITLE.length).toBeLessThanOrEqual(60);
    expect(DEFAULT_DESCRIPTION.length).toBeGreaterThanOrEqual(110);
    expect(DEFAULT_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });
  it("public page titles fit with the brand suffix and descriptions fit a snippet", () => {
    for (const page of Object.values(sitePages)) {
      expect(`${page.title} | InterviewWin`.length).toBeLessThanOrEqual(62);
      expect(page.description.length).toBeLessThanOrEqual(170);
    }
  });
});

describe("structured data", () => {
  it("offers the real INR packs, from the free plan to the largest pack", () => {
    const offers = softwareJsonLd().offers as { lowPrice: number; highPrice: number; priceCurrency: string; offerCount: number };
    expect(offers.priceCurrency).toBe("INR");
    expect(offers.lowPrice).toBe(0);
    expect(offers.highPrice).toBe(Math.max(...Object.values(PAID_PLANS).map(plan => plan.amountInr)));
    expect(offers.offerCount).toBe(Object.keys(PAID_PLANS).length + 1);
  });
  it("numbers breadcrumbs from 1 with absolute URLs", () => {
    const list = breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Blog", path: "/blog" }]).itemListElement as { position: number; item: string }[];
    expect(list.map(item => item.position)).toEqual([1, 2]);
    expect(list[1].item).toBe(`${SITE_URL}/blog`);
  });
  it("maps FAQ entries to Question and Answer", () => {
    const faq = faqJsonLd([{ question: "Q?", answer: "A." }]);
    expect(faq.mainEntity).toEqual([{ "@type": "Question", name: "Q?", acceptedAnswer: { "@type": "Answer", text: "A." } }]);
  });
  it("points an article at its own URL and share image", () => {
    const article = articleJsonLd({ path: "/blog/x", title: "T", description: "D", published: "2026-11-29", updated: "2026-11-30", keywords: ["a", "b"], image: postOgImage("x") });
    expect(article.publisher).toMatchObject({ "@type": "Organization", "@id": `${SITE_URL}/#organization`, url: `${SITE_URL}/`, alternateName: "InterviewWin" });
    expect(article).toMatchObject({ url: `${SITE_URL}/blog/x`, image: `${SITE_URL}/og/blog/x`, dateModified: "2026-11-30", keywords: "a, b" });
  });
  it("gives every page a share image, the post's own card when it has one", () => {
    const images = (metadata: ReturnType<typeof pageMetadata>) => (metadata.openGraph?.images as { url: string }[]).map(image => image.url);
    expect(images(pageMetadata({ title: "t", description: "d", path: "/plans" }))).toEqual([DEFAULT_OG_IMAGE]);
    expect(images(pageMetadata({ title: "t", description: "d", path: "/blog/x", image: postOgImage("x") }))).toEqual(["/og/blog/x"]);
  });
});

describe("home FAQ", () => {
  it("quotes the real pack prices", () => {
    const pricing = homeFaq(false).find(entry => entry.question === "How much does it cost?");
    for (const plan of Object.values(PAID_PLANS)) expect(pricing?.answer).toContain(`₹${plan.amountInr} for ${plan.minutes} minutes`);
  });
  it("describes storage for the build in use", () => {
    const storage = (browser: boolean) => homeFaq(browser).find(entry => entry.question === "Where is my information stored?")?.answer;
    expect(storage(true)).toContain("this browser");
    expect(storage(false)).toContain("Your account");
  });
});

describe("blog posts", () => {
  it("have unique, URL-safe slugs", () => {
    const slugs = posts.map(post => post.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
  it("have titles and descriptions that fit search results", () => {
    for (const post of posts) {
      expect(post.seoTitle.length, post.slug).toBeLessThanOrEqual(60);
      expect(post.description.length, post.slug).toBeGreaterThanOrEqual(110);
      expect(post.description.length, post.slug).toBeLessThanOrEqual(170);
    }
  });
  it("states the current free allowance in the guide and pricing snippet", () => {
    const guide = getPost("free-ai-interview-assistant");
    for (const copy of [guide?.description, guide?.summary, guide?.faq.at(-1)?.answer, sitePages.plans.description]) {
      expect(copy).toContain(`${FREE_MONTHLY_MINUTES} free live minutes`);
    }
  });
  it("put their primary keyword in the title", () => {
    for (const post of posts) {
      const words = post.keywords[0].split(" ").filter(word => word.length > 3);
      const title = post.seoTitle.toLowerCase();
      expect(words.every(word => title.includes(word)), `${post.slug}: ${post.keywords[0]}`).toBe(true);
    }
  });
  it("have valid dates, a summary and at least three FAQs", () => {
    for (const post of posts) {
      expect(post.published).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(post.updated >= post.published).toBe(true);
      expect(post.summary.length).toBeGreaterThan(120);
      expect(post.faq.length).toBeGreaterThanOrEqual(3);
    }
  });
  it("finds posts by slug and suggests related reading without the post itself", () => {
    expect(getPost("star-method-examples")?.title).toContain("STAR");
    expect(getPost("missing")).toBeUndefined();
    const related = relatedPosts("parakeet-ai-alternatives");
    expect(related).toHaveLength(3);
    expect(related.map(post => post.slug)).not.toContain("parakeet-ai-alternatives");
    expect(related[0].category).toBe("AI interview tools");
    expect(relatedPosts("missing")).toEqual([]);
  });
  it("groups every post under exactly one category", () => {
    expect(postsByCategory().flatMap(group => group.posts)).toHaveLength(posts.length);
  });
  it("formats dates without the server's time zone", () => {
    expect(formatPostDate("2026-11-29")).toBe("29 November 2026");
    expect(formatPostDate("2027-01-05")).toBe("5 January 2027");
  });
});

describe("robots.txt", () => {
  it("allows the site, blocks only the API and names the sitemap", () => {
    const rules = robots();
    expect(rules.rules).toEqual([{ userAgent: "*", allow: "/", disallow: [...CRAWL_DISALLOW] }]);
    expect(CRAWL_DISALLOW).toEqual(["/api/"]);
    expect(rules.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });
});

describe("sitemap.xml", () => {
  const urls = sitemap().map(entry => entry.url);
  it("lists the home page, every public page and every post once", () => {
    expect(urls).toContain(`${SITE_URL}/`);
    expect(urls).toContain(`${SITE_URL}/download`);
    expect(urls).toContain(`${SITE_URL}/blog`);
    for (const slug of Object.keys(sitePages)) expect(urls).toContain(`${SITE_URL}/${slug}`);
    for (const post of posts) expect(urls).toContain(absoluteUrl(postPath(post.slug)));
    expect(new Set(urls).size).toBe(urls.length);
  });
  it("leaves out the app and the API", () => {
    expect(urls.some(url => /\/(interview|workspace|desktop|api)(\/|$|\?)/.test(url))).toBe(false);
  });
});

describe("session guides", () => {
  it("gives each mode a distinct page with working related links and a matching app feature", async () => {
    const urls = sitemap().map(entry => entry.url);
    const map = await readAssistantMap().text();
    expect(sessionSlugs).toHaveLength(4);
    expect(new Set(sessionSlugs.map(slug => sessionGuides[slug].title)).size).toBe(sessionSlugs.length);
    expect(isSessionSlug("constructor")).toBe(false);
    for (const slug of sessionSlugs) {
      const guide = sessionGuides[slug];
      const url = absoluteUrl(`/${slug}`);
      expect(urls).toContain(url);
      expect(map).toContain(url);
      expect(softwareJsonLd().featureList).toContain(guide.label);
      expect(`${guide.title} | InterviewWin`.length).toBeLessThanOrEqual(62);
      expect(guide.description.length).toBeLessThanOrEqual(170);
      for (const [, path] of guide.reading) expect(urls).toContain(absoluteUrl(path));
    }
  });
});

describe("the home demo video", () => {
  it("is described to search engines as a video on YouTube", async () => {
    const { videoJsonLd } = await import("@/lib/seo");
    const video = videoJsonLd();
    expect(video).toMatchObject({ "@type": "VideoObject", duration: "PT1M41S", uploadDate: "2026-12-13T07:44:49Z", embedUrl: "https://www.youtube.com/embed/lPIeIPc7U8M", url: "https://www.youtube.com/watch?v=lPIeIPc7U8M" });
    expect((video.thumbnailUrl as string[])[0]).toMatch(/^https:\/\/.+\/demo-video-poster\.webp$/);
  });

  it("shows our poster first and loads nothing from YouTube until it is played", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { HomeHeroVideo } = await import("@/components/home-hero-video");
    const markup = renderToStaticMarkup(createElement(HomeHeroVideo));
    expect(markup).toContain("Play video");
    expect(markup).toContain("Meet InterviewWin");
    expect(markup).toContain("Full demo · 1:41");
    expect(markup).toContain("demo-video-poster.webp");
    expect(markup).not.toContain("<iframe");
    expect(markup).not.toContain("youtube");
  });
});
