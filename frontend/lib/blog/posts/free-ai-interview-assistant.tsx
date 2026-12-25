import Link from "next/link";
import { Callout, CompareTable, ProductNote } from "@/components/blog/prose";
import { FREE_MONTHLY_MINUTES, PAID_PLANS } from "@/lib/plans";
import type { BlogPost } from "../types";

const starter = PAID_PLANS.starter;

function Body() {
  return <>
    <h2 id="what-free-means">What “free” usually means</h2>
    <p>Running a live interview assistant costs money every minute: speech recognition, an AI model and servers. That is why “free” in this category almost always means one of three things:</p>
    <CompareTable caption="What free AI interview tools really offer" head={["Type of free", "What you get", "Good for"]} rows={[
      ["Free trial of a live copilot", "A few minutes, or a handful of short sessions", "Testing speed and answer quality before you pay"],
      ["Free practice tools", "Mock questions, feedback, question banks", "Preparing in the days before an interview"],
      ["General AI chatbots", "Help drafting answers, before the interview", "Preparing stories and researching the company"],
    ]} />
    <p>A free plan that covers a full 45-minute live interview, every time, is rare. When you see one, check what it does with your audio and data, because something has to pay for it.</p>

    <p>Before using live minutes, <Link href="/tools/ats-match">compare your resume with the job description</Link> and pick one skill to defend. Then <Link href="/tools/mock-interview">practise a three-question interview</Link> without signing up.</p>
    <h2 id="free-prep">What you can genuinely do for free</h2>
    <p>Start with the <Link href="/blog/self-introduction-generator">free self-introduction generator</Link>. Write a draft and time it before opening a live session. This takes no interview minutes.</p>
    <ul>
      <li><strong>Prepare with a chatbot.</strong> Paste the job description and your resume, and ask for the ten questions you are most likely to get. Then write your own answers. Do not memorise the bot’s.</li>
      <li><strong>Build five stories.</strong> Most behavioural questions can be answered with five good examples. Use the <Link href="/blog/star-method-examples">STAR method</Link> to shape them.</li>
      <li><strong>Nail the opener.</strong> “Tell me about yourself” comes first in almost every interview. <Link href="/blog/tell-me-about-yourself-answer">Here is a simple structure</Link>.</li>
      <li><strong>Record yourself.</strong> Answer three questions on your phone’s camera and watch it back. It is uncomfortable and it works.</li>
      <li><strong>Rehearse the setup.</strong> Test your audio, camera and internet with our <Link href="/blog/online-interview-tips">online interview checklist</Link>.</li>
    </ul>

    <h2 id="free-trial">How to test an assistant with one project story</h2>
    <p>Before starting the clock, choose one project you can discuss and add your resume. Ask a friend to run a practice call with you. Agree on using AI before turning on the microphone.</p>
    <Callout title="Try these two questions">
      <p>“Tell me about something that went wrong on that project.” Check that the suggestion uses the right project and distinguishes your work from the team’s.</p>
      <p>Next, ask “How did you know the fix worked?” Look for a specific test or observation. If an answer invents a percentage, leave it out and explain what you actually checked.</p>
    </Callout>
    <p>End the live session before reviewing your answers. Use the <Link href="/blog/mock-interview-questions#rubric">free mock interview scorecard</Link> to rate focus, detail and reasoning without spending more live minutes.</p>

    <h2 id="when-to-pay">When it is worth paying</h2>
    <p>Pay when a real interview is on your calendar and the tool passed your test. Choose a pricing model that matches your schedule: a one-time pack for a few interviews, or a subscription only if you have many over several weeks. Avoid anything that renews automatically if you only need it once.</p>

    <ProductNote href="/interview?view=live&signup=1" cta="Start free">
      <p><strong>InterviewWin includes {FREE_MONTHLY_MINUTES} free live minutes each month.</strong> No card is required. Unused free minutes reset at the start of each calendar month. <Link href="/plans">One-time packs</Link> start at ₹{starter.amountInr} for {starter.minutes} minutes. Purchased minutes never expire.</p>
    </ProductNote>
  </>;
}

export const post: BlogPost = {
  slug: "free-ai-interview-assistant",
  title: "Free AI interview assistants: what you really get for free",
  seoTitle: `Free AI Interview Assistant | ${FREE_MONTHLY_MINUTES} Live Minutes a Month`,
  description: `Try InterviewWin with ${FREE_MONTHLY_MINUTES} free live minutes each month, no card required. Test it with two practice questions and score your answers without using extra minutes.`,
  category: "AI interview tools",
  keywords: ["free ai interview assistant", "ai interview assistant free", "interview copilot free", "interview ai tool free", "ai interview helper free"],
  published: "2026-11-29",
  updated: "2026-12-25",
  readingMinutes: 4,
  summary: `InterviewWin gives you ${FREE_MONTHLY_MINUTES} free live minutes every month without a card. That’s enough for a short practice round. For longer practice, use the free self-introduction generator and mock interview scorecard. Neither uses live minutes.`,
  faq: [
    { question: "Is there a completely free AI interview assistant?", answer: "Live interview assistants almost always limit free use to a trial, because every live minute costs money to run. Practice tools and general chatbots are free for preparation." },
    { question: "Can I use ChatGPT for interview practice?", answer: "Yes. Give it a public job description and ask it to play the interviewer, one question at a time. Use your own examples and check any factual claims before relying on a response." },
    { question: "Does InterviewWin have a free plan?", answer: `Yes. You get ${FREE_MONTHLY_MINUTES} free live minutes every month with no card required. Free minutes reset monthly. A one-time pack costs ₹${starter.amountInr} for ${starter.minutes} minutes.` },
  ],
  Body,
};
