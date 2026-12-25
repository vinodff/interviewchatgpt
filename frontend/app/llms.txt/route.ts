import { practiceTools, toolPath } from "@/lib/practice";
import { postPath, posts } from "@/lib/blog";
import { FREE_MONTHLY_MINUTES, PAID_PLANS } from "@/lib/plans";
import { absoluteUrl } from "@/lib/seo";
import { sessionGuides, sessionSlugs } from "@/lib/session-guides";

export const dynamic = "force-static";

/** A plain-text map of the site for AI assistants and answer engines (llmstxt.org), built from the same data as the pages. */
export function GET() {
  const packs = Object.values(PAID_PLANS).map(plan => `₹${plan.amountInr} for ${plan.minutes} minutes`).join(", ");
  const link = (label: string, path: string, note?: string) => `- [${label}](${absoluteUrl(path)})${note ? `: ${note}` : ""}`;
  const body = [
    "# InterviewWin",
    "",
    "> InterviewWin is a real-time AI interview assistant (interview copilot). During a live video interview it hears the question, draws on the candidate's own resume and notes, and shows a short, clear answer on screen within seconds. It runs in the browser and as a free desktop app for Windows 10/11 and macOS 13 or later. It should be used only where the interviewer and the organisation allow AI assistance.",
    "",
    `Every account gets ${FREE_MONTHLY_MINUTES} free live minutes each month with no card needed. One-time packs cost ${packs}. Paid minutes never expire. Payment by UPI, cards and net banking.`,
    "",
    "## Session modes",
    "",
    "A mobile browser uses a room microphone for Interview, Meeting and Group Discussion. MCQ test requires the Windows or Mac desktop app. Use assistance only with consent and where the rules allow it.",
    "",
    ...sessionSlugs.map(slug => link(sessionGuides[slug].label, `/${slug}`, sessionGuides[slug].description)),
    "",
    "## Product",
    "",
    link("Home", "/", "what InterviewWin does, with an interactive preview"),
    link("Features", "/features", "resume-grounded answers, glanceable key points, desktop app"),
    link("How it works", "/how-it-works", "three-step setup"),
    link("Pricing", "/plans", "one-time INR minute packs"),
    link("Desktop app", "/download", "Windows and Mac download"),
    link("Help center", "/help", "setup, audio, desktop app, data and billing"),
    "",
    "## Free practice tools",
    link("All free tools", "/tools"),
    link("Short interview practice videos", "/practice", "Excel introduction, Telugu to English, group discussion and timed practice"),
    ...practiceTools.map(tool=>link(tool.name,toolPath(tool),tool.intro)),
    "",
    "## Guides",
    "",
    ...posts.map(post => link(post.title, postPath(post.slug), post.description)),
    "",
    "## Company",
    "",
    link("About", "/about"),
    link("Contact", "/contact"),
    link("Privacy policy", "/privacy"),
    link("Terms", "/terms"),
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
