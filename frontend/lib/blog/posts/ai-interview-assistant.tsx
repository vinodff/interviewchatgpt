import Link from "next/link";
import { Callout, CompareTable, ProductNote } from "@/components/blog/prose";
import { FREE_MONTHLY_MINUTES, PAID_PLANS } from "@/lib/plans";
import type { BlogPost } from "../types";

function Body() {
  return <>
    <h2 id="what-it-is">What an AI interview assistant is (and what it is not)</h2>
    <p>Search for “AI interview assistant” and you will find three different kinds of products under one name. It helps to know which one you are looking at:</p>
    <ul>
      <li><strong>Live interview assistants</strong>, also called <strong>interview copilots</strong>. They run during a real video interview, listen to the question and show a suggested answer on your screen. This guide is about these.</li>
      <li><strong>Mock interview tools.</strong> They ask you practice questions and give feedback afterwards. Useful for preparation, but they do nothing during the real call.</li>
      <li><strong>Recruiter-side AI interviewers.</strong> Hiring teams use them to screen candidates. If a company sends you a link to an “AI interview”, this is what you will meet.</li>
    </ul>

    <h2 id="how-it-works">How a live AI interview assistant works, step by step</h2>
    <ol>
      <li><strong>It hears the question.</strong> In a browser, the assistant can usually only use your microphone. A desktop app can also hear your computer’s audio, which is where the interviewer’s voice comes from on Zoom, Microsoft Teams or Google Meet.</li>
      <li><strong>It turns speech into text.</strong> A live transcript shows what was said, so you can check that the question was heard correctly.</li>
      <li><strong>It works out what is being asked.</strong> Interviewers ramble, rephrase and add context. A good assistant pulls out the actual question.</li>
      <li><strong>It drafts an answer from your background.</strong> This is where tools differ most. The useful ones read your resume and project notes so the answer is about <em>your</em> work, not a generic template.</li>
      <li><strong>It shows the answer so you can glance at it.</strong> Short points you can read in a second are worth more than a perfect paragraph you have to read word for word.</li>
    </ol>

    <Callout title="Why speed matters more than polish">
      <p>In a live conversation you have a few seconds before a pause feels long. An assistant that takes ten seconds to show a beautiful answer is less useful than one that shows three clear points in two or three seconds.</p>
    </Callout>

    <h2 id="browser-or-desktop">Browser or desktop app?</h2>
    <p>Choose by the input you need. A <Link href="/mobile-interview-assistant">phone beside a laptop</Link> can hear a question through the room microphone. For a panel exercise, <Link href="/ai-group-discussion-assistant">Group Discussion</Link> can wait for your name or candidate number. For a client call, <Link href="/ai-meeting-assistant">Meeting</Link> uses a goal you set before the call. If you need to read a permitted <Link href="/ai-mcq-solver">practice MCQ from a screenshot</Link>, choose the desktop app.</p>
    <p>Browsers are easy to start with: nothing to install, and they work on a phone. Their limit is audio. A browser tab cannot listen to another app, so it only hears the interviewer through your microphone, which is unreliable with headphones on.</p>
    <p>A desktop app can capture system audio directly, keep a small answer window on top of your call, and read a question shown on your screen, such as a coding problem. If you interview on a laptop, a desktop app is usually the more reliable choice.</p>

    <h2 id="how-to-choose">7 things to check before you pay for one</h2>
    <ol>
      <li><strong>Speed.</strong> Time how long it takes from the end of a question to the first useful line of an answer.</li>
      <li><strong>Grounding in your resume.</strong> Ask it about a project on your resume. A good answer names that project; a weak one gives a generic story.</li>
      <li><strong>Readability.</strong> Can you take in the answer in one glance? Look for key points, adjustable text size and a layout that does not cover the interviewer’s face.</li>
      <li><strong>Your call app.</strong> Check it works with what your interviews actually use: Zoom, Microsoft Teams, Google Meet or Webex.</li>
      <li><strong>Pricing that fits how often you interview.</strong> A monthly subscription suits weeks of back-to-back interviews. If you have two interviews this month, paying per minute or per session is usually cheaper. See the table below.</li>
      <li><strong>Privacy.</strong> Find out whether audio is recorded and stored, and whether you can delete your sessions.</li>
      <li><strong>A trial long enough to judge.</strong> You only need a few minutes to test speed and quality. Do it before the day of a real interview, never during it.</li>
    </ol>

    <h2 id="pricing-models">The three pricing models</h2>
    <CompareTable caption="How AI interview assistants are usually priced" head={["Model", "How it works", "Best for", "Watch out for"]} rows={[
      ["Monthly subscription", "Pay every month (or prepay a quarter or year)", "Many interviews over several weeks", "Auto-renewal, and paying for months you do not use"],
      ["Credit packs", "Each credit covers a session or a block of time", "A handful of interviews", "How much time one credit really buys"],
      ["Minute packs", "Buy minutes once, spend them as you go", "One-off interviews, unpredictable schedules", "Whether minutes expire"],
    ]} />

    <h2 id="use-it-well">How to use one well</h2>
    <ul>
      <li><strong>Prepare first.</strong> An assistant works best as a prompt for what you already know. Practise your key stories with the <Link href="/blog/star-method-examples">STAR method</Link> before the interview.</li>
      <li><strong>Make it yours.</strong> Add your resume and notes on real projects. Never claim experience you do not have, even if a suggestion does.</li>
      <li><strong>Check the rules.</strong> Use live assistance only where the interviewer and the organisation allow it. Some companies forbid any outside help, especially in coding tests and proctored assessments.</li>
      <li><strong>Look at the interviewer, not the screen.</strong> Glance, then talk. Reading an answer aloud word for word is easy to spot and sounds unnatural.</li>
    </ul>

    <p>Deciding between tools? <Link href="/blog/cluely-vs-lockedin-ai">Compare Cluely and LockedIn AI</Link> with the same practice question, then estimate how many minutes your interviews would use.</p>
    <ProductNote>
      <p><strong>Where InterviewWin fits.</strong> InterviewWin works in the browser and as a free desktop app for Windows and Mac. It hears the question, draws on your resume and shows key points first. Try <Link href="/blog/free-ai-interview-assistant">{FREE_MONTHLY_MINUTES} free live minutes each month</Link> without a card. One-time packs start at ₹{PAID_PLANS.starter.amountInr} for {PAID_PLANS.starter.minutes} minutes. Paid minutes never expire. <Link href="/plans">See pricing</Link>.</p>
    </ProductNote>
  </>;
}

export const post: BlogPost = {
  slug: "ai-interview-assistant",
  title: "AI interview assistants: how they work, and how to choose one",
  seoTitle: "AI Interview Assistant: How It Works & How to Choose",
  description: "What a real-time AI interview assistant does, how it turns a question into an answer from your resume, and the seven things to check before you pay for one.",
  category: "AI interview tools",
  keywords: ["ai interview assistant", "interview copilot", "ai interview helper", "real time interview assistant", "best ai interview assistant", "ai interview answer generator"],
  published: "2026-11-29",
  updated: "2026-12-25",
  readingMinutes: 7,
  summary: "An AI interview assistant, often called an interview copilot, listens to the question during a live video interview, turns it into text and shows a short suggested answer on your screen within seconds. The good ones are fast, built on your own resume, easy to read at a glance, and priced for how often you actually interview.",
  faq: [
    { question: "What is an AI interview assistant?", answer: "It is software that runs during a live video interview. It listens to the interviewer, transcribes the question and shows a suggested answer on your screen, ideally based on your own resume and projects." },
    { question: "Does an AI interview assistant work with Zoom, Teams and Google Meet?", answer: "Desktop apps that capture system audio work with any call app, including Zoom, Microsoft Teams and Google Meet. Browser-based assistants usually hear the interviewer only through your microphone." },
    { question: "Is it allowed to use an AI interview assistant?", answer: "It depends on the interview. Use live assistance only where the interviewer and the organisation allow it. Many companies forbid outside help in coding tests and proctored assessments." },
    { question: "How fast should an AI interview assistant be?", answer: "Aim for the first useful line of an answer within two or three seconds of the question ending. Longer than that and the pause starts to feel awkward." },
    { question: "Is there a free AI interview assistant?", answer: `Yes. InterviewWin includes ${FREE_MONTHLY_MINUTES} free live minutes every month with no card required. You can also practise with the mock interview scorecard without using live minutes.` },
  ],
  Body,
};
