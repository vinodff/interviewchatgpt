import { describe, expect, it, vi, afterEach } from "vitest";
import { buildStory, checkResume, feedback, followUp, keywordMatch, projectQuestions, sampleResume, starSample } from "@/lib/practice-engine";
import { practiceTools, toolPath } from "@/lib/practice";
import { rememberGuideClick, trackPractice, trackLiveCompletion } from "@/lib/meta-pixel";
import { practiceGuides } from "@/lib/blog/practice-guides";
import { getPost } from "@/lib/blog";
import sitemap from "@/app/sitemap";

afterEach(()=>vi.unstubAllGlobals());
describe("public practice tools", () => {
  it("identifies independent signals without awarding points for dates alone", () => {
    expect(checkResume(sampleResume).count).toBe(7);
    expect(checkResume("Education\nProject 2025").checks.find(([label])=>label==="Evidence")?.[1]).toBe(false);
    expect(checkResume("help ".repeat(40)).checks.at(-1)?.[1]).toBe(false);
  });
  it("handles technical punctuation, repetition and word boundaries", () => {
    expect(keywordMatch("JavaScript, C# and Power BI plus .NET", "Java C++ C# powerbi .NET C#")).toMatchObject({
      percent:60, total:5, missing:["java","c++"],
    });
    expect(keywordMatch("anything","we are looking for the")).toMatchObject({percent:null});
    expect(keywordMatch("SQL","SQL sql sql")).toMatchObject({percent:100,total:1});
  });
  it("selects evidence and removes contact details from question prompts", () => {
    expect(projectQuestions(sampleResume).join(" ")).toContain("verify the numbers");
    expect(projectQuestions("Please contact me at test@example.org")).toEqual([]);
    expect(projectQuestions("Built a SQL report to find errors")[0]).toContain("duplicate data");
  });
  it("preserves facts and adjusts feedback to the words used",()=>{
    expect(feedback(buildStory(starSample).story)).toEqual([]);
    expect(buildStory(starSample).story).toBe(starSample.join(" "));
    expect(buildStory(["I fixed it","It worked!"]).story).toBe("I fixed it. It worked!");
    expect(followUp("I built this with React")).toContain("React");
    expect(followUp("I helped 30 customers")).toContain("numbers");
    expect(feedback("Our team did it")).toHaveLength(3);
    expect(feedback("I checked the order because the totals differed")).toHaveLength(0);
  });
  it("links all five tools and 30 exercises to the public catalogue",()=>{
    const paths = sitemap().map(entry=>new URL(entry.url).pathname);
    expect(practiceTools).toHaveLength(5);
    expect(paths.filter(path => path === "/practice")).toHaveLength(1);
    expect(practiceGuides).toHaveLength(30);
    for(const tool of practiceTools) {
      expect(paths).toContain(toolPath(tool));
      expect(getPost(tool.guide)).toBeDefined();
    }
    for(const post of practiceGuides) expect(paths).toContain("/blog/"+post.slug);
  });
  it.each([
    ["/practice","Video practice"],
    ["/blog/how-to-disagree-in-a-group-discussion","Discussion practice"],
    ["/blog/telugu-to-english-interview-practice","Telugu practice"],
  ])("attributes a practice completion from %s without query data", (pathname, label) => {
    const storage = new Map<string,string>();
    const fbq = vi.fn();
    vi.stubGlobal("window", {fbq, location:{pathname, search:"?private=example"}, sessionStorage:{
      getItem:(k:string)=>storage.get(k),setItem:(k:string,v:string)=>storage.set(k,v),
    }});
    rememberGuideClick();
    trackPractice("resume-checker");
    expect(fbq.mock.calls).toEqual([["trackCustom","PracticeCompleted",{content_name:"Resume checker", content_category:label}]]);
  });
  it("only emits a fixed label once per tool per tab",()=>{
    const fbq=vi.fn();
    const storage = new Map<string,string>();
    vi.stubGlobal("window",{fbq,sessionStorage:{getItem:(k:string)=>storage.get(k),setItem:(k:string,v:string)=>storage.set(k,v)}});
    trackPractice("resume-checker");
    trackPractice("resume-checker");
    trackLiveCompletion();
    trackLiveCompletion();
    expect(fbq.mock.calls).toEqual([["trackCustom","PracticeCompleted",{content_name:"Resume checker"}], ["trackCustom","FirstLiveSessionInTab",{}]]);
  });
});
