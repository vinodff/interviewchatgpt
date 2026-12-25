import Link from "next/link";
import { GuideLink } from "@/components/blog/guide-link";
import { ArrowRight, FileDown, UsersRound } from "lucide-react";
import { JsonLd } from "@/components/json-ld";
import { absoluteUrl, breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import { PracticeControls } from "./practice-controls";
import "./practice.css";

const title = "Free interview practice videos and 30-second drills";
const description = "Rehearse a self-introduction, answer in English from a Telugu example and disagree politely in a group discussion. Includes transcripts and a free classroom worksheet.";
export const metadata = pageMetadata({ title, description, path: "/practice" });

const drills = [
  {
    id: "excel",
    label: "Self-introduction",
    heading: "What did you spot in Excel?",
    seconds: 22.68,
    prompt: "Pick a tool you know. Describe a time you used it, what you noticed and why that matters for the job.",
    check: "Could your listener name the problem you caught?",
    href: "/blog/self-introduction-generator",
    action: "Build your introduction",
    lines: [
      "“I know Excel.” What would you say next?",
      "Give it a setting. “I checked the receipts for our college festival. The totals looked fine at first.”",
      "Show the catch. “Then I grouped refunds by date and spotted two that had been entered twice.”",
      "Connect it to the job. “That’s what I like about analyst work. I get to check what the numbers really mean.”",
      "Your turn. Pick one thing you found. Say it in 30 seconds.",
    ],
  },
  {
    id: "telugu",
    label: "Telugu to English",
    heading: "What did you do?",
    seconds: 26.68,
    prompt: "Think of a time you helped a team. Say what you did in Telugu, then tell the same story in two short English sentences.",
    check: "Did you keep the action and the result when you switched languages?",
    href: "/blog/telugu-to-english-interview-practice",
    action: "Try more bilingual answers",
    lines: [
      "“What did you do?”",
      "తెలుగులో ఆలోచించి ఇంగ్లీష్‌లో ఎలా చెప్పాలి?",
      "The problem. “Only two volunteers could cover the afternoon shift.”",
      "ముందు తెలుగులో. “నేను లిస్ట్ చూసి నలుగురికి ఫోన్ చేశాను. ముగ్గురు మధ్యాహ్నం రావడానికి ఒప్పుకున్నారు.”",
      "Now in English. “I checked the list and called four volunteers. Three agreed to switch to the afternoon.”",
      "Your turn.",
      "మీరు ఏం చేశారు?",
      "Say it in two short sentences.",
    ],
  },
  {
    id: "discussion",
    label: "Group discussion",
    heading: "Should every club charge a fee?",
    seconds: 22.8,
    prompt: "A classmate suggests charging a fee because people book seats and skip events. Acknowledge the problem, explain your concern and offer another idea.",
    check: "Does your alternative solve the empty-seat problem?",
    href: "/blog/how-to-disagree-in-a-group-discussion",
    action: "Practise a polite disagreement",
    lines: [
      "Would you disagree? A classmate says, “People book seats and never turn up. Every club should charge a fee.”",
      "Find common ground. “I agree that empty seats are frustrating when there’s a waiting list.”",
      "Name your concern. “My worry is that a fee could put off people trying the club for the first time.”",
      "Offer another idea. “Could we ask people to confirm the day before and give unused seats to the waiting list?”",
      "Your turn. What would you propose instead of a fee?",
    ],
  },
];

export default function PracticePage() {
  const videos = drills.map(drill => ({
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: drill.heading,
    description: drill.prompt,
    url: absoluteUrl(`/practice#${drill.id}`),
    contentUrl: absoluteUrl(`/practice/${drill.id}.mp4`),
    thumbnailUrl: [absoluteUrl(`/practice/${drill.id}.png`)],
    duration: `PT${drill.seconds}S`,
    uploadDate: "2026-12-25",
    inLanguage: drill.id === "telugu" ? ["te", "en"] : "en",
    transcript: drill.lines.join(" "),
  }));

  return <div className="landing-container rehearsal-page">
    <JsonLd data={[breadcrumbJsonLd([{name: "Home", path: "/"}, {name: "Practice", path: "/practice"}]), ...videos]} />
    <p className="rehearsal-label">Free interview practice</p>
    <h1>What would you say in 30 seconds?</h1>
    <p className="rehearsal-lead">Watch a silent example or read the transcript. Then put the answer in your own words. The timer uses no microphone and records nothing.</p>
    <nav aria-label="Jump to an exercise">
      {drills.map((drill, i) => <a key={drill.id} href={`#${drill.id}`}>0{i + 1} · {drill.label}</a>)}
    </nav>
    {drills.map((drill, i) => (
      <article className="rehearsal" key={drill.id} id={drill.id} aria-labelledby={drill.id + "-title"}>
        <div className="rehearsal-heading">
          <p className="rehearsal-label">0{i + 1} / {drill.label}</p>
          <h2 id={drill.id + "-title"}>{drill.heading}</h2>
        </div>
        <video controls playsInline preload="none" width="1080" height="1920"
          aria-label={`${drill.label}, silent example, ${Math.round(drill.seconds)} seconds`}
          poster={`/practice/${drill.id}.png`} src={`/practice/${drill.id}.mp4`}>
          Read the transcript below for the full example.
        </video>
        <div className="rehearsal-body">
          <details>
            <summary>Read the transcript</summary>
            {drill.lines.map(line => <p key={line} lang={/[\u0c00-\u0c7f]/u.test(line) ? "te" : "en"}>{line}</p>)}
          </details>
          <p>{drill.prompt}</p>
          <PracticeControls label={drill.label} link={videos[i].url} />
          <p><strong>Check yourself.</strong> {drill.check}</p>
          <GuideLink prefetch={false} href={drill.href}>{drill.action} <ArrowRight size={18} aria-hidden /></GuideLink>
        </div>
      </article>
    ))}
    <aside className="rehearsal-partners">
      <UsersRound size={28} aria-hidden />
      <h2>Practising with a partner?</h2>
      <p>Take turns answering. Ask your partner to repeat one detail they remember and ask one follow-up question. Then try the answer again.</p>
      <a href="/interviewwin-mock-interview.pdf" download><FileDown size={18} aria-hidden /> Download the scorecard (PDF)</a>
      <Link href="/blog/peer-interview-workshop">Run a classroom workshop <ArrowRight size={18} aria-hidden /></Link>
    </aside>
  </div>;
}
