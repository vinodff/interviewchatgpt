import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { GuideLink } from "@/components/blog/guide-link";
import { JsonLd } from "@/components/json-ld";
import { PracticeForm } from "@/components/practice-form";
import { practiceTools, toolBySlug, toolPath } from "@/lib/practice";
import { absoluteUrl, breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import { getPost, postPath } from "@/lib/blog";
import "../practice.css";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export function generateStaticParams() {return practiceTools.map(({slug}) => ({slug}));}
export async function generateMetadata({params}: Props) {
  const tool = toolBySlug((await params).slug);
  if (!tool) notFound();
  return pageMetadata({title:tool.title, description:tool.intro, path:toolPath(tool)});
}

export default async function ToolPage({params}: Props) {
  const tool = toolBySlug((await params).slug);
  if (!tool) notFound();
  const path = toolPath(tool);
  const guide = getPost(tool.guide);
  return <div className="landing-container pt-page">
    <JsonLd data={[breadcrumbJsonLd([{name:"Home",path:"/"},{name:"Free tools",path:"/tools"},{name:tool.name,path}]),{
      "@context":"https://schema.org", "@type":"WebApplication", name:tool.name, url:absoluteUrl(path),
      description:tool.intro, operatingSystem:"Web", applicationCategory:"EducationalApplication",
      offers:{"@type":"Offer",price:0,priceCurrency:"INR"},
    }]}/>
    <Link className="pt-tag" href="/tools"><ArrowLeft size={15}/> All free tools</Link>
    <h1>{tool.title}</h1><p className="pt-lead">{tool.intro}</p>
    <div className="pt-layout">
      <PracticeForm tool={tool} key={tool.slug}/>
      <div className="pt-side">
        <aside><h2>How it works</h2><p>{tool.scope}</p>
          <p>No account or credit card needed. The main tool uses local rules. Optional AI feedback depends on your browser.</p></aside>
        <aside><h2>Try this next</h2><p>{tool.teaching}</p>
          {guide && <Link href={postPath(guide.slug)}>{guide.title}</Link>}</aside>
        <GuideLink href="/interview?view=live&signup=1" className="pt-tag">Start a live practice session <ArrowRight size={16}/></GuideLink>
      </div>
    </div>
    <nav className="pt-note" aria-label="More free tools">{practiceTools.filter(x=>x!==tool).map(item=><Link prefetch={false} key={item.slug} href={toolPath(item)}>{item.name}</Link>)}</nav>
  </div>;
}
