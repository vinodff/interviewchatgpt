import Link from "next/link";
import { IntroBuilder } from "@/components/blog/intro-builder";
import { SampleAnswer } from "@/components/blog/prose";
import type { BlogPost } from "../types";

function Body() {
  return <>
    <IntroBuilder />
    <noscript><p>Enable JavaScript to build and time your draft, or use the examples below.</p></noscript>
    <h2 id="example">A self-introduction for a fresher without an internship</h2>
    <SampleAnswer label="B.Com graduate · accounts assistant">
      <p>“I just finished my B.Com. I handled ticket sales for our college festival, and at the end of the first day our cash total was short. I checked the receipts against the payment sheet and found two UPI payments marked as cash. I liked tracing that difference back to its source. That’s what drew me to this accounts assistant position.”</p>
    </SampleAnswer>
    <p>Notice what the interviewer can ask next. How did you match the UPI entries to the receipts? If you can walk through that step, you have a useful example even without a formal job.</p>
    <h2 id="experienced">An introduction for an experienced candidate</h2>
    <SampleAnswer label="Support engineer · moving to a platform team">
      <p>“I’ve spent three years helping customers resolve API issues. Last quarter I noticed that most of our integration tickets started with an expired token. I added a check to our setup guide and showed the support team how to use it. That experience made me want to work on the developer tools themselves.”</p>
    </SampleAnswer>
    <h2 id="practice">Rehearse a shorter answer</h2>
    <p>Read your draft aloud once with the timer, then hide it and repeat just the problem, your action and why the role fits. Keep the version that sounds more like you. For a longer interview, expand the story using the <Link href="/blog/star-method-examples">STAR examples</Link>.</p>
    <p>Ask a partner to <Link href="/blog/mock-interview-questions">score a mock interview</Link> using your introduction and two follow-up questions.</p>
    <p>Pick another starting point from <Link href="/blog/tell-me-about-yourself-answer">five answers to “Tell me about yourself”</Link> or <Link href="/mobile-interview-assistant">set up a practice call on your phone</Link>.</p>
  </>;
}

export const post: BlogPost = {
  slug: "self-introduction-generator",
  title: "Free self-introduction generator for interviews",
  seoTitle: "Free Self-Introduction Generator for Interviews | Freshers",
  description: "Build a personal answer to “Tell me about yourself” with your project, result and target role. Edit, copy and time your introduction for free, without signing in.",
  category: "Interview answers",
  keywords: ["self-introduction generator", "tell me about yourself generator", "self introduction for freshers"],
  published: "2026-12-24", updated: "2026-12-24", readingMinutes: 3,
  summary: "Choose your experience level and add four details. Get an editable answer to “Tell me about yourself”, then time a practice run and try a follow-up question.",
  faq: [
    { question: "Is the introduction generator free?", answer: "Yes. Building, editing and timing your answer uses no InterviewWin minutes. A separate live session requires an account." },
    { question: "Does the builder invent project results?", answer: "No. It combines your details using sentence starters. Replace the sample facts with things you really did before using a draft." },
    { question: "Does the timer record my voice?", answer: "No. The timer measures elapsed time. The reading estimate uses your word count and selected speaking pace. Copy the draft before leaving if you want to keep it." },
  ],
  Body,
};
