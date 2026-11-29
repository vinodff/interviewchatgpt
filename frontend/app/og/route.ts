import { ogCard } from "@/components/og-card";

export const dynamic = "force-static";

/** The site's default share card, at a stable URL that pages, structured data and tests can name. */
export function GET() {
  return ogCard({ eyebrow: "Real-time AI interview assistant", title: "Hear the question. See a clear answer in seconds.", footer: "Browser · Windows · Mac" });
}
