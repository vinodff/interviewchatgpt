import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock3 } from "lucide-react";
import { JsonLd } from "@/components/json-ld";
import { PageIntro } from "@/components/site-pages";
import { BLOG_DESCRIPTION, BLOG_PATH, BLOG_TITLE, formatPostDate, postPath, postsByCategory } from "@/lib/blog";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import "./blog.css";

export const metadata: Metadata = pageMetadata({ title: BLOG_TITLE, description: BLOG_DESCRIPTION, path: BLOG_PATH });

export default function BlogIndex() {
  const groups = postsByCategory();
  return <>
    <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Blog", path: BLOG_PATH }])} />
    <PageIntro eyebrow="THE INTERVIEWWIN BLOG" title="Interview guides that get to the point." description="Sample answers you can adapt, set-up checklists for online interviews, and straight comparisons of AI interview assistants." />
    <div className="landing-container blog-index">
      {groups.map(group => <section key={group.category} aria-labelledby={`cat-${group.category}`}>
        <h2 id={`cat-${group.category}`} className="blog-index-heading">{group.category}</h2>
        <div className="blog-cards">
          {group.posts.map(post => <article key={post.slug} className="blog-card">
            <p className="blog-card-meta"><time dateTime={post.updated}>{formatPostDate(post.updated)}</time><span aria-hidden="true">·</span><span><Clock3 size={13} aria-hidden="true" /> {post.readingMinutes} min read</span></p>
            <h3><Link href={postPath(post.slug)}>{post.title}</Link></h3>
            <p>{post.description}</p>
            <span className="blog-card-more" aria-hidden="true">Read the guide <ArrowRight size={15} /></span>
          </article>)}
        </div>
      </section>)}
    </div>
  </>;
}
