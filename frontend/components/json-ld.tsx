import { serializeJsonLd } from "@/lib/seo";

/** Structured data for search engines. The data is our own static content, serialized with "<" escaped. */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
