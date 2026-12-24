import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, ListChecks, PhoneCall, UsersRound } from "lucide-react";
import { sessionGuides, sessionSlugs, type SessionSlug } from "@/lib/session-guides";
import { FREE_MONTHLY_MINUTES } from "@/lib/plans";
import "./session-guides.css";

const icons = {
  "mobile-interview-assistant": BriefcaseBusiness,
  "ai-meeting-assistant": PhoneCall,
  "ai-group-discussion-assistant": UsersRound,
  "ai-mcq-solver": ListChecks,
};

export function SessionDirectory() {
  return <section className="landing-container mode-directory" aria-labelledby="session-options">
    <p className="eyebrow">INTERVIEWWIN MODES</p>
    <h2 id="session-options">What do you want to practise?</h2>
    <p>Use your phone or desktop for live conversations. For questions on your screen, use the Windows or Mac app.</p>
    <div>{sessionSlugs.map(slug => {
      const Icon = icons[slug];
      const guide = sessionGuides[slug];
      return <Link key={slug} href={`/${slug}`}>
        <Icon size={23} aria-hidden="true" /><strong>{guide.label}</strong>
        <span>{guide.exampleTitle} <ArrowRight size={16} aria-hidden="true" /></span>
      </Link>;
    })}</div>
  </section>;
}

const questions = [
  ["Which data structure removes the oldest item first?", "A. Stack", "B. Queue", "C. Set", "B. A queue removes items in first-in, first-out order. A stack removes the most recent item first."],
  ["What is the next number in 3, 7, 15, 31?", "A. 47", "B. 62", "C. 63", "C. Double the previous number and add one. For 31, that gives 62 + 1 = 63."],
  ["Which word completes “Each of the reports ___ a summary”?", "A. has", "B. have", "C. are", "A. The subject is “each”, which takes a singular verb. The plural noun “reports” belongs to the phrase that follows it."],
] as const;

function PracticeQuiz() {
  return <section className="mode-quiz"><h2>Three practice MCQs with explanations</h2>
    {questions.map(([question, a, b, c, reason]) => <div key={question}>
      <h3>{question}</h3>
      <ul>{[a, b, c].map(choice => <li key={choice}>{choice}</li>)}</ul>
      <details><summary>Check answer</summary><p>{reason}</p></details>
    </div>)}
  </section>;
}

export function SessionGuidePage({ slug }: { slug: SessionSlug }) {
  const guide = sessionGuides[slug];
  const desktop = slug === "ai-mcq-solver";
  const Icon = icons[slug];
  return <article className="landing-container mode-guide">
    <nav aria-label="Breadcrumb"><Link href="/">Home</Link> / <Link href="/features">Features</Link> / {guide.label}</nav>
    <div className="mode-hero">
      <header>
        <p className="eyebrow"><Icon size={19} aria-hidden="true" /> {desktop ? "WINDOWS AND MAC" : "BROWSER AND DESKTOP"}</p>
        <h1>{guide.heading}</h1><p>{guide.intro}</p>
        <Link className="button button-primary" href={desktop ? "/download" : "/interview?view=live"}>
          {desktop ? "Get the desktop app" : "Open live sessions"} <ArrowRight size={17} aria-hidden="true" />
        </Link>
        <p className="mode-credit">{FREE_MONTHLY_MINUTES} free minutes each month. <Link href="/plans">See pricing</Link></p>
      </header>
      <section className="mode-example">
        <span>WORKED EXAMPLE</span><h2>{guide.exampleTitle}</h2>
        <p>{guide.context}</p><p className="mode-question">{guide.prompt}</p>
        <span>{desktop ? "ANSWER AND REASON" : "SUGGESTED REPLY"}</span><blockquote>{guide.reply}</blockquote>
      </section>
    </div>
    <div className="mode-details">
      <section><h2>{desktop ? "How to check a screenshot" : "How to start a session"}</h2>
        <ol>{guide.steps.map(([title, detail]) => <li key={title}><h3>{title}</h3><p>{detail}</p></li>)}</ol>
        <aside><strong>Try it in practice</strong><p>{guide.takeaway}</p></aside>
        <p>Use AI only when the organiser’s rules allow it and everyone involved agrees. Review suggestions before using them.</p>
      </section>
      {desktop && <PracticeQuiz />}
      <section><h2>Common questions</h2>
        {guide.faq.map(entry => <details key={entry.question}><summary>{entry.question}</summary><p>{entry.answer}</p></details>)}
      </section>
      <nav aria-label="Related reading"><h2>Explore next</h2>
        {guide.reading.map(([label, href]) => <Link href={href} key={href}>{label} <ArrowRight size={16} aria-hidden="true" /></Link>)}
      </nav>
    </div>
  </article>;
}
