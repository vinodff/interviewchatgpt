import Link from "next/link";
import { MockScorecard } from "@/components/blog/mock-scorecard";
import { ProductNote, SampleAnswer } from "@/components/blog/prose";
import { practiceQuestions } from "../practice-questions";
import type { BlogPost } from "../types";

function Body() {
  return <>
    <p><a href="/interviewwin-mock-interview.pdf" download>Download the questions and scorecard (2-page PDF)</a> or <a href="#questions">read all 10 questions</a>. Students, mentors and placement teams can print and share the worksheet for free.</p>
    <p>On your own? <Link href="/tools/mock-interview">Start a three-question mock interview</Link> with a follow-up based on your first answer. Mentors can use the <Link href="/blog/peer-interview-workshop">peer interview workshop</Link> to set up groups, rotate roles and collect feedback.</p>
    <MockScorecard />
    <h2 id="workshop">Run a 15-minute mock interview in pairs</h2>
    <p>Spend one minute choosing a job and three questions. For six minutes, one partner interviews the other. Allow a minute for each answer and a minute for its follow-up. Switch roles for another six minutes. In the last two minutes, each person gives one specific suggestion and the other retries their opening sentence.</p>
    <h2 id="questions">10 mock interview questions with follow-ups</h2>
    {practiceQuestions.map(({ topic, question, followUp, cue }, index) =>
      <section key={topic} id={"question-" + (index + 1)} style={{ scrollMarginTop: "7rem" }}>
        <h3>{index + 1}. {question}</h3>
        <p><strong>Follow-up</strong> · {followUp}<br /><strong>Practice tip</strong> · {cue}</p>
      </section>)}
    <h2 id="rubric">How to score an answer out of six</h2>
    <p>Give up to two points each for focus, detail and reasoning. A missing point gets zero, a vague one gets one and a clear one gets two. Use the score to choose what to practise. It doesn’t predict a hiring decision.</p>
    <SampleAnswer label="Question 2 · Example from a campus project">
      <p>“I built the sign-up form for our college workshop. During testing, two of us booked the last seat at the same time. I moved the seat check to the server and asked my teammate to try again with me. This time one of us got a booking and the other joined the waitlist.”</p>
    </SampleAnswer>
    <p>This earns 2 for focus because the opening names the feature, 2 for detail because the speaker identifies their change, and 2 for reasoning because the test shows why it mattered. “We built a booking website” gets 1 for focus and leaves the other two parts unanswered.</p>
    <p>For question one, <Link href="/blog/self-introduction-generator">build a short introduction</Link>. For teamwork questions, try <Link href="/blog/star-method-examples">a STAR example</Link>. Running a placement workshop? Finish with a <Link href="/blog/group-discussion-topics">group discussion topic</Link>.</p>
    <ProductNote cta="Practise with InterviewWin" href="/interview?view=live&signup=1">
      <p>For a second round, agree with your partner to use live prompts. Start a practice session and ask them to choose a follow-up you haven’t seen.</p>
    </ProductNote>
  </>;
}

export const post: BlogPost = {
  slug: "mock-interview-questions",
  title: "10 mock interview questions for freshers with a free scorecard",
  seoTitle: "Mock Interview Questions for Freshers | Free Scorecard PDF",
  description: "Practise 10 mock interview questions for freshers with follow-ups, a scored sample answer and a printable PDF for campus placements. No sign-in required.",
  category: "Interview tips",
  keywords: ["mock interview questions for freshers", "mock interview scorecard", "campus placement practice"],
  published: "2026-12-24", updated: "2026-12-25", readingMinutes: 5,
  summary: "Pick a question, answer it aloud and ask a friend to score your response. Each question includes a follow-up you can use in a campus placement practice round.",
  faq: [
    { question: "Can I practise without work experience?", answer: "Yes. Pick examples from a class project, a club, volunteer work or a college event. Explain the part you actually did." },
    { question: "Can our placement cell use the worksheet?", answer: "Yes. You can print and share the free PDF with your students. It includes ten question pairs and a scorecard for three answers." },
    { question: "Do I need an account to use the scorecard?", answer: "No. The scorecard runs in your browser. It uses no microphone or interview minutes. Live practice is a separate feature that requires an account." },
  ],
  Body,
};
