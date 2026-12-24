import type { Metadata } from "next";
import { PAID_PLANS } from "./plans";
import { sessionGuides, sessionSlugs } from "./session-guides";
import { businessName, supportEmail, supportPhone } from "./site-content";
import { DEMO_VIDEO, demoVideoEmbedUrl, demoVideoWatchUrl } from "./demo-video";

/** The one public origin. Canonicals, the sitemap and structured data all build on it. */
export const SITE_URL = "https://www.interviewwin.live";
export const SITE_NAME = "InterviewWin";
export const DEFAULT_TITLE = "Real-Time AI Interview Assistant & Copilot | InterviewWin";
export const DEFAULT_DESCRIPTION = "Get real-time AI interview answers based on your resume. Practise meetings and group discussions on your phone or desktop. Solve MCQs on Windows and Mac.";
/**
 * Crawling is blocked only for the API. The app pages (/interview, /desktop) stay crawlable on purpose:
 * they carry a noindex tag, and Google must be able to fetch them to see it. Blocking them here would
 * leave every "Start live interview" link as an "indexed, though blocked by robots.txt" URL.
 */
export const CRAWL_DISALLOW = ["/api/"] as const;
const WHATSAPP_CHANNEL = "https://whatsapp.com/channel/0029Vb9TBYA29753CLP4tI0w";

type JsonLd = Record<string, unknown>;
export type FaqEntry = { question: string; answer: string };
export type Crumb = { name: string; path: string };

/** Absolute URL for a site path ("/" or "/blog/x"); never a trailing slash except the root. */
export function absoluteUrl(path: string): string {
  if (!path.startsWith("/")) throw new Error(`Site paths start with "/": ${path}`);
  return path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path.replace(/\/+$/, "")}`;
}

/** Share cards live at stable routes (app/og): file-based images get hashed URLs and are not inherited by pages that set their own openGraph. */
export const DEFAULT_OG_IMAGE = "/og";
export function postOgImage(slug: string): string {
  return `/og/blog/${slug}`;
}

/**
 * Full metadata for one public page. Child openGraph objects replace the parent's rather than merge,
 * so this repeats the site name and locale and sets the page's own canonical and og:url.
 * `title` goes through the layout's "%s | InterviewWin" template unless `absoluteTitle` is set.
 */
export function pageMetadata({ title, description, path, absoluteTitle = false, image = DEFAULT_OG_IMAGE }: { title: string; description: string; path: string; absoluteTitle?: boolean; image?: string }): Metadata {
  const shownTitle = absoluteTitle ? title : `${title} | ${SITE_NAME}`;
  const images = [{ url: image, width: 1200, height: 630, alt: shownTitle }];
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: { title: shownTitle, description, url: path, siteName: SITE_NAME, type: "website", locale: "en_IN", images },
    twitter: { card: "summary_large_image", title: shownTitle, description, images: [image] },
  };
}

/** JSON for a <script type="application/ld+json">, with "<" escaped so text can never close the tag. */
export function serializeJsonLd(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function organizationJsonLd(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: businessName,
    alternateName: SITE_NAME,
    url: absoluteUrl("/"),
    logo: absoluteUrl("/desktop-app-icon.png"),
    email: supportEmail,
    sameAs: [WHATSAPP_CHANNEL],
    contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: supportEmail, telephone: supportPhone.replace(/\s+/g, ""), areaServed: "IN", availableLanguage: ["English"] },
  };
}

export function websiteJsonLd(): JsonLd {
  return { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: SITE_NAME, url: absoluteUrl("/"), publisher: { "@id": `${SITE_URL}/#organization` }, inLanguage: "en" };
}

/** The demo video in the home hero, so search results can show it as a video. */
export function videoJsonLd(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: DEMO_VIDEO.title,
    description: DEMO_VIDEO.description,
    thumbnailUrl: [absoluteUrl(DEMO_VIDEO.poster), `https://i.ytimg.com/vi/${DEMO_VIDEO.id}/hqdefault.jpg`],
    uploadDate: DEMO_VIDEO.uploadDate,
    duration: DEMO_VIDEO.isoDuration,
    embedUrl: demoVideoEmbedUrl(),
    url: demoVideoWatchUrl(),
    publisher: { "@id": `${SITE_URL}/#organization` },
  };
}

/** The product, with its real one-time INR minute packs as the offer range. */
export function softwareJsonLd(): JsonLd {
  const prices = Object.values(PAID_PLANS).map(plan => plan.amountInr);
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": absoluteUrl("/") + "#software",
    featureList: sessionSlugs.map(slug => sessionGuides[slug].label),
    name: SITE_NAME,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web, Windows 10, Windows 11, macOS 13 or later",
    url: absoluteUrl("/"),
    description: DEFAULT_DESCRIPTION,
    publisher: { "@id": `${SITE_URL}/#organization` },
    offers: { "@type": "AggregateOffer", priceCurrency: "INR", lowPrice: Math.min(0, ...prices), highPrice: Math.max(...prices), offerCount: prices.length + 1, url: absoluteUrl("/plans") },
  };
}

export function faqJsonLd(entries: readonly FaqEntry[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: entries.map(({ question, answer }) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })),
  };
}

export function breadcrumbJsonLd(crumbs: readonly Crumb[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({ "@type": "ListItem", position: index + 1, name: crumb.name, item: absoluteUrl(crumb.path) })),
  };
}

export type ArticleInput = { path: string; title: string; description: string; published: string; updated: string; keywords: readonly string[]; image: string };

export function articleJsonLd(article: ArticleInput): JsonLd {
  const url = absoluteUrl(article.path);
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: article.title,
    description: article.description,
    url,
    mainEntityOfPage: url,
    image: absoluteUrl(article.image),
    datePublished: article.published,
    dateModified: article.updated,
    keywords: article.keywords.join(", "),
    inLanguage: "en",
    author: { "@type": "Organization", name: `${SITE_NAME} Team`, url: absoluteUrl("/about") },
    publisher: { "@id": `${SITE_URL}/#organization` },
  };
}
