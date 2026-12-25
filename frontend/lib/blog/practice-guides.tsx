import { GuideLink } from "@/components/blog/guide-link";
import { SampleAnswer } from "@/components/blog/prose";
import { practiceDate, practiceTools, toolPath } from "@/lib/practice";
import career from "./career-guides.json";
import technical from "./technical-guides.json";
import placement from "./placement-guides.json";
import type { BlogCategory, BlogPost } from "./types";

type Draft = Pick<BlogPost, "title" | "slug" | "seoTitle" | "description" | "summary" | "faq"> & {
  keyword: string;
  tool: string;
  sections: {heading: string; paragraphs: string[]; steps?: string[]; example?: string}[];
};

function publish(drafts: Draft[], category: BlogCategory): BlogPost[] {
  return drafts.map(({keyword,tool,sections,...info})=>{
    const destination = practiceTools.find(item => toolPath(item) === tool);
    if (!destination) throw new Error("Unknown tool in " + info.slug);
    const words = sections.flatMap(s=>[...s.paragraphs, ...(s.steps ?? []), s.example ?? ""]).join(" ").split(/\s+/).length;
    return {
      ...info, category, keywords: [keyword.toLowerCase()], published: practiceDate, updated: practiceDate,
      readingMinutes: Math.max(2, Math.ceil(words/180)),
      Body: function PracticeGuide() {
        return <>
          {sections.map(({heading,paragraphs,steps,example},index)=><section key={heading}>
            <h2 id={"step-" + (index+1)}>{heading}</h2>
            {paragraphs.map(p=><p key={p}>{p}</p>)}
            {steps && steps.length > 0 && <ol>{steps.map(s=><li key={s}>{s}</li>)}</ol>}
            {example && <SampleAnswer label="Worked example"><p>{example}</p></SampleAnswer>}
          </section>)}
          <aside className="blog-product"><div><strong>Practise with your own example</strong><p>No account or live minutes required.</p></div>
            <GuideLink className="button button-primary" href={tool}>{destination.name}</GuideLink>
          </aside>
          <p><small>Prepared by the InterviewWin team with AI assistance. The scenarios are illustrative. Use examples you can explain from your own work.</small></p>
        </>;
      },
    };
  });
}

export const practiceGuides = [
  ...publish(career, "Behavioural interviews"),
  ...publish(placement, "Campus placements"),
  ...publish(technical, "Technical interviews"),
];
