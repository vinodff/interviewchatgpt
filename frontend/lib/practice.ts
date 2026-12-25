export const practiceTools = [
  { slug: "resume-checker", name: "Resume checker", title: "Free resume checker for job applications",
    intro: "Paste a resume to check its structure, evidence and readability. Get a checklist of concrete fixes before you apply.",
    action: "Check my resume", guide: "tell-me-about-yourself-answer",
    teaching: "Replace “responsible for customer support” with a description of one change. For example, “I grouped repeat questions by topic and turned the three most common requests into a setup guide.”",
    scope: "Each passed check counts once. The checklist reads plain text. It can’t inspect PDF layout or predict hiring outcomes." },
  { slug: "ats-match", name: "ATS keyword match", title: "Free ATS resume and job description match",
    intro: "Compare your resume with a job description. See which role terms appear in both, which are missing and how the keyword match is calculated.",
    action: "Compare keywords", guide: "mock-interview-questions",
    teaching: "If the posting asks for SQL, describe a query you actually wrote. Mention the tables, what you checked and how the result informed a decision. Ignore tools you have never used.",
    scope: "The percentage is the fraction of the displayed terms found in your resume. It is a text comparison. Employers use different screening criteria." },
  { slug: "resume-questions", name: "Resume question generator", title: "Free resume interview question generator",
    intro: "Turn project bullets from your resume into specific interview questions. Practise ownership, decisions, evidence and follow-up questions.",
    action: "Generate questions", guide: "star-method-examples",
    teaching: "Ask a partner to pick one question at random. For a claim about faster reports, explain how you measured both runs, which data you held constant and what else changed.",
    scope: "The generator selects up to four distinct work or project lines, prioritising actions and measurements. Paste just the relevant bullets to focus the session." },
  { slug: "mock-interview", name: "Mock interview", title: "Free mock interview with practice feedback",
    intro: "Choose a role, answer three questions one at a time and review your responses. Get a targeted follow-up and a short practice plan.",
    action: "Start mock interview", guide: "mock-interview-questions",
    teaching: "Read each prompt once, answer aloud and type the main points. If a partner is available, have them ask the follow-up before you review the original answer.",
    scope: "Feedback looks for signals such as personal responsibility, a reason and evidence. It cannot assess technical accuracy, pronunciation or hiring potential." },
  { slug: "star-answer-builder", name: "STAR answer builder", title: "Free STAR interview answer builder",
    intro: "Turn your situation, task, action and result into a spoken interview answer. Check its length and see where a specific detail could help.",
    action: "Build my answer", guide: "star-method-examples",
    teaching: "For a deadline story, keep the setup short. Spend more time on the decision you made and how you checked the outcome. If you have no metric, use an observable change.",
    scope: "The builder joins your own words in STAR order. The speaking estimate assumes 130 words a minute. Time yourself for a more accurate reading." },
] as const;

export type Tool = (typeof practiceTools)[number];
export const toolBySlug = (slug: string) => practiceTools.find(tool => tool.slug === slug);
export const toolPath = (tool: Tool) => "/tools/" + tool.slug;
export const practiceDate = "2026-12-25";
