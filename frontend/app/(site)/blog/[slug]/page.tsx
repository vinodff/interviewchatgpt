import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ChevronRight, Clock3 } from "lucide-react";
import { JsonLd } from "@/components/json-ld";
import { ShareLinks } from "@/components/blog/share-links";
import { BLOG_PATH, formatPostDate, getPost, postPath, posts, relatedPosts } from "@/lib/blog";
import { absoluteUrl, articleJsonLd, breadcrumbJsonLd, faqJsonLd, pageMetadata, postOgImage } from "@/lib/seo";
import "../blog.css";
import "@/components/blog/practice-tools.css";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;

export function generateStaticParams() { return posts.map(post => ({ slug: post.slug })); }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = getPost((await params).slug);
  if (!post) return { title: "Page not found" };
  const path = postPath(post.slug);
  const base = pageMetadata({ title: post.seoTitle, description: post.description, path, absoluteTitle: true, image: postOgImage(post.slug) });
  return {
    ...base,
    keywords: [...post.keywords],
    openGraph: { ...base.openGraph, type: "article", publishedTime: post.published, modifiedTime: post.updated, section: post.category, tags: [...post.keywords] },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const post = getPost((await params).slug);
  if (!post) notFound();
  const path = postPath(post.slug);
  const { Body } = post;
  const crumbs = [{ name: "Home", path: "/" }, { name: "Blog", path: BLOG_PATH }, { name: post.title, path }];
  return <>
    <JsonLd data={[articleJsonLd({ path, title: post.title, description: post.description, published: post.published, updated: post.updated, keywords: post.keywords, image: postOgImage(post.slug) }), breadcrumbJsonLd(crumbs), faqJsonLd(post.faq)]} />
    <article className="landing-container blog-post">
      <nav className="blog-crumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={13} aria-hidden="true" /><Link href={BLOG_PATH}>Blog</Link><ChevronRight size={13} aria-hidden="true" /><span aria-current="page">{post.title}</span></nav>
      <header className="blog-post-header">
        <p className="eyebrow">{post.category.toUpperCase()}</p>
        <h1>{post.title}</h1>
        <p className="blog-post-meta">By the InterviewWin team<span aria-hidden="true">·</span>Updated <time dateTime={post.updated}>{formatPostDate(post.updated)}</time><span aria-hidden="true">·</span><Clock3 size={13} aria-hidden="true" /> {post.readingMinutes} min read</p>
      </header>
      <section className="blog-summary" aria-label="The short answer"><p className="blog-summary-label">The short answer</p><p>{post.summary}</p></section>
      <div className="blog-prose"><Body /></div>
      <section className="blog-faq" aria-labelledby="faq-heading">
        <h2 id="faq-heading">Frequently asked questions</h2>
        {post.faq.map(entry => <details key={entry.question}><summary>{entry.question}</summary><p>{entry.answer}</p></details>)}
      </section>
      <ShareLinks url={absoluteUrl(path)} title={post.title} />
    </article>
    <aside className="landing-container blog-related" aria-labelledby="related-heading">
      <h2 id="related-heading">Keep reading</h2>
      <div className="blog-cards">{relatedPosts(post.slug).map(related => <article key={related.slug} className="blog-card">
        <p className="blog-card-meta">{related.category}</p>
        <h3><Link href={postPath(related.slug)}>{related.title}</Link></h3>
        <span className="blog-card-more" aria-hidden="true">Read <ArrowRight size={15} /></span>
      </article>)}</div>
    </aside>
  </>;
}
