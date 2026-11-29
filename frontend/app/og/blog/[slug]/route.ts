import { ogCard } from "@/components/og-card";
import { getPost, posts } from "@/lib/blog";

export const dynamicParams = false;

export function generateStaticParams() { return posts.map(post => ({ slug: post.slug })); }

/** One share card per post, generated at build time. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const post = getPost((await params).slug);
  if (!post) return new Response("Not found", { status: 404 });
  return ogCard({ eyebrow: post.category, title: post.title, footer: `${post.readingMinutes} min read · InterviewWin blog` });
}
