import { practiceTools, practiceDate, toolPath } from "@/lib/practice";
import type { MetadataRoute } from "next";
import { BLOG_PATH, postPath, posts } from "@/lib/blog";
import { absoluteUrl } from "@/lib/seo";
import { sessionSlugs } from "@/lib/session-guides";
import { sitePages, type SitePage } from "@/lib/site-content";

/** When the public pages last changed meaningfully. Bump it with real content changes, not on every build. */
const SITE_UPDATED = "2026-11-29";
const MODES_UPDATED = "2026-12-24";
const PRICING_UPDATED = "2026-12-25";
const LEGAL_PAGES: readonly SitePage[] = ["privacy", "terms", "refund-policy", "shipping-policy"];

export default function sitemap(): MetadataRoute.Sitemap {
  const newestPost = posts.reduce((latest, post) => (post.updated > latest ? post.updated : latest), SITE_UPDATED);
  const pages = (Object.keys(sitePages) as SitePage[]).map(slug => ({
    url: absoluteUrl(`/${slug}`),
    lastModified: slug === "plans" ? PRICING_UPDATED : slug === "features" || slug === "help" ? MODES_UPDATED : SITE_UPDATED,
    changeFrequency: "monthly" as const,
    priority: LEGAL_PAGES.includes(slug) ? 0.3 : slug === "plans" || slug === "features" ? 0.8 : 0.6,
  }));
  return [
    { url: absoluteUrl("/"), lastModified: PRICING_UPDATED, changeFrequency: "weekly", priority: 1 },
    { url: absoluteUrl("/practice"), lastModified: practiceDate, changeFrequency: "monthly", priority: 0.8 },
    { url: absoluteUrl("/download"), lastModified: MODES_UPDATED, changeFrequency: "monthly", priority: 0.8 },
    ...pages,
    ...["/tools", ...practiceTools.map(toolPath)].map(path => ({url:absoluteUrl(path),lastModified:practiceDate})),
    ...sessionSlugs.map(slug => ({ url: absoluteUrl(`/${slug}`), lastModified: MODES_UPDATED })),
    { url: absoluteUrl(BLOG_PATH), lastModified: newestPost, changeFrequency: "weekly", priority: 0.7 },
    ...posts.map(post => ({ url: absoluteUrl(postPath(post.slug)), lastModified: post.updated, changeFrequency: "monthly" as const, priority: 0.7 })),
  ];
}
