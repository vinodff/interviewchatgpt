import Link from "next/link";
import { ArrowUpRight, FileCheck2, ListChecks, MessageCircleQuestion, MessagesSquare, PenLine } from "lucide-react";
import { JsonLd } from "@/components/json-ld";
import { practiceTools, toolPath } from "@/lib/practice";
import { absoluteUrl, breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import "./practice.css";

const intro = "Check your resume, compare a job description, generate project questions, practise a mock interview and build a STAR answer. No account or live minutes needed.";
export const metadata = pageMetadata({ title: "Free interview practice and resume tools", description: intro, path: "/tools" });
const icons = [FileCheck2, ListChecks, MessageCircleQuestion, MessagesSquare, PenLine];

export default function PracticeIndex() {
  return <div className="landing-container pt-page">
    <JsonLd data={[breadcrumbJsonLd([{name:"Home",path:"/"},{name:"Free tools",path:"/tools"}]), {
      "@context":"https://schema.org", "@type":"ItemList", itemListElement:practiceTools.map((tool,i)=>({
        "@type":"ListItem", position:i+1, name:tool.name, url:absoluteUrl(toolPath(tool)),
      })),
    }]} />
    <p className="pt-tag">Free practice tools</p>
    <h1>Get ready for your next interview.</h1>
    <p className="pt-lead">Start with a job description or practise a question right away. No sign-up, microphone or live minutes required.</p>
    <div className="pt-grid">{practiceTools.map((tool,i)=>{
      const Icon=icons[i];
      return <Link prefetch={false} className="pt-card" key={tool.slug} href={toolPath(tool)}><Icon size={26}/><h2>{tool.name}</h2><p>{tool.intro}</p><span>Open tool <ArrowUpRight size={18}/></span></Link>;
    })}
      <Link className="pt-card pt-more" href="/blog/self-introduction-generator"><PenLine size={26}/><h2>Self-introduction builder</h2><p>Draft a short introduction, edit it and time yourself before a call.</p><span>Build an introduction <ArrowUpRight size={18}/></span></Link>
    </div>
    <p className="pt-note">Prefer a spoken exercise? <Link href="/practice">Try three short practice videos</Link> with a timer, including Telugu to English and group discussion.</p>
    <p className="pt-note">Practising with friends? <Link href="/blog/mock-interview-questions#rubric">Use the peer scorecard</Link> or <Link href="/blog">browse the full guide library</Link>.</p>
  </div>;
}
