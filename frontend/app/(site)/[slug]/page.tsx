import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SitePageContent } from "@/components/site-pages";
import { JsonLd } from "@/components/json-ld";
import { breadcrumbJsonLd, faqJsonLd, pageMetadata } from "@/lib/seo";
import { helpItems, isSitePage, sitePages } from "@/lib/site-content";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
export const dynamicParams = false;

export function generateStaticParams() { return Object.keys(sitePages).map(slug => ({ slug })); }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (!isSitePage(slug)) return { title: "Page not found" };
  const page = sitePages[slug];
  return pageMetadata({ title: page.title, description: page.description, path: `/${slug}` });
}

export default async function Page({ params, searchParams }: Props) {
  const { slug } = await params;
  if (!isSitePage(slug)) notFound();
  const query = slug === "contact" ? await searchParams : {};
  const selectedPlan = query.plan === "starter" || query.plan === "pro" || query.plan === "value" ? query.plan : undefined;
  const crumbs = breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: sitePages[slug].title, path: `/${slug}` }]);
  // The help center's questions are already plain data, so they double as FAQ structured data.
  const structured = slug === "help" ? [crumbs, faqJsonLd(helpItems)] : [crumbs];
  return <><JsonLd data={structured} /><SitePageContent slug={slug} selectedPlan={selectedPlan} /></>;
}
