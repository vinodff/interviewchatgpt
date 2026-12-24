import { ogCard } from "@/components/og-card";
import { isSessionSlug, sessionGuides, sessionSlugs } from "@/lib/session-guides";

export const dynamicParams = false;
export function generateStaticParams() { return sessionSlugs.map(slug => ({ slug })); }

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isSessionSlug(slug)) return new Response("Not found", { status: 404 });
  const guide = sessionGuides[slug];
  return ogCard({ eyebrow: guide.label, title: guide.heading, footer: guide.exampleTitle });
}
