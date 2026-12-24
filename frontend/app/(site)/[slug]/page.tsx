import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SitePageContent } from "@/components/site-pages";
import { JsonLd } from "@/components/json-ld";
import { SessionGuidePage } from "@/components/session-guides";
import { isSessionSlug, sessionGuides, sessionSlugs } from "@/lib/session-guides";
import { breadcrumbJsonLd, faqJsonLd, pageMetadata } from "@/lib/seo";
import { helpItems, isSitePage, sitePages } from "@/lib/site-content";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
export const dynamicParams = false;

export function generateStaticParams() { return [...Object.keys(sitePages), ...sessionSlugs].map(slug => ({ slug })); }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (isSessionSlug(slug)) {
    const { title, description } = sessionGuides[slug];
    return pageMetadata({ title, description, path: `/${slug}`, image: `/og/modes/${slug}` });
  }
  if (!isSitePage(slug)) return { title: "Page not found" };
  const page = sitePages[slug];
  return pageMetadata({ title: page.title, description: page.description, path: `/${slug}` });
}

export default async function Page({ params, searchParams }: Props) {
  const { slug } = await params;
  if (isSessionSlug(slug)) {
    const guide = sessionGuides[slug];
    const trail = [{ name: "Home", path: "/" }, { name: "Features", path: "/features" }, { name: guide.label, path: `/${slug}` }];
    return <>
      <JsonLd data={[breadcrumbJsonLd(trail), faqJsonLd(guide.faq)]} />
      <SessionGuidePage slug={slug} />
    </>;
  }
  if (!isSitePage(slug)) notFound();
  const query = slug === "contact" ? await searchParams : {};
  const selectedPlan = query.plan === "starter" || query.plan === "pro" || query.plan === "value" ? query.plan : undefined;
  const crumbs = breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: sitePages[slug].title, path: `/${slug}` }]);
  // The help center's questions are already plain data, so they double as FAQ structured data.
  const structured = slug === "help" ? [crumbs, faqJsonLd(helpItems)] : [crumbs];
  return <><JsonLd data={structured} /><SitePageContent slug={slug} selectedPlan={selectedPlan} /></>;
}
