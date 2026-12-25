import Link from "next/link";
import { Callout, ProductNote, SampleAnswer } from "@/components/blog/prose";
import type { BlogPost } from "../types";

function Body() {
  return <>
    <h2 id="clarify">What if the recruiter quotes one total?</h2>
    <SampleAnswer label="Clarifying a salary range"><p>“Could you break the package down into fixed salary, variable pay and any joining bonus? I’d like to compare the recurring part with the range we discussed.”</p></SampleAnswer>
    <p>Write each component on its own line. A joining payment changes the first year, while a target bonus depends on its conditions. Use the <Link href="/blog/questions-to-ask-interviewer">questions to ask your interviewer</Link> to clarify the responsibilities before settling on a range.</p>
    <h2 id="why-they-ask">Why interviewers ask</h2>
    <p>Usually for one practical reason: to check that you and the company are in the same range before anyone spends more time. It is not a trick question, but the first number said out loud tends to anchor the rest of the conversation. That is why it pays to prepare.</p>

    <h2 id="research">Step 1: know your range before the call</h2>
    <ul>
      <li><strong>Salary sites.</strong> Look up the role and city on Glassdoor, AmbitionBox (strong for Indian companies), Levels.fyi (strong for tech) and job postings that show pay.</li>
      <li><strong>People.</strong> Ask friends or seniors in similar roles. A range from two real people beats any website.</li>
      <li><strong>Your floor.</strong> Decide the lowest offer you would accept, and keep it to yourself.</li>
    </ul>
    <p>Turn this into a range whose bottom is a little above your floor. If the market range is ₹8 to ₹11 lakh and your floor is ₹8.5 lakh, your stated range could be ₹9.5 to ₹11 lakh.</p>

    <h2 id="india">Step 2: in India, know your CTC details</h2>
    <p>Indian offers are quoted as CTC (cost to company), which can include a variable bonus, employer PF contributions, insurance and one-time payments. Two offers with the same CTC can mean very different take-home pay. When you give a number, say whether you mean CTC or fixed pay, and ask how the offer is split.</p>
    <Callout title="If they ask for your current CTC">
      <p>Answer honestly; many companies verify it with payslips. Then move the conversation to the role: “My current CTC is ₹6 lakh. For this role, given the scope and the market, I’m looking at ₹8 to ₹9 lakh.” Base your number on market data for the new role, not only on a fixed hike percentage.</p>
    </Callout>

    <h2 id="samples">Sample answers</h2>
    <SampleAnswer label="Fresher, India">
      <p>“As a fresher, I’m most focused on the learning and the role. Based on what I’ve seen for similar roles in Bangalore, I understand the range is around ₹5 to ₹7 lakh CTC, and I’d be comfortable within that. I’m also happy to hear the range you have budgeted.”</p>
    </SampleAnswer>
    <SampleAnswer label="Experienced, India, switching jobs">
      <p>“I’m currently at ₹12 lakh CTC with ₹10.5 lakh fixed. For this role, with the larger scope and my experience leading the payments migration, I’m looking for ₹16 to ₹18 lakh CTC, with most of it fixed. I’m flexible depending on the overall package.”</p>
    </SampleAnswer>
    <SampleAnswer label="United States">
      <p>“Based on my research for this role in Austin and my five years of experience, I’m targeting a base salary between $115,000 and $130,000. I’m open to discussing the whole package, including equity and benefits.”</p>
    </SampleAnswer>

    <h2 id="too-early">If they ask in the first five minutes</h2>
    <p>You can politely ask to understand the role first: “I’d love to learn more about the responsibilities before naming a number. Could you share the range budgeted for this role?” If they insist, give your researched range. Avoid saying “anything is fine”: it signals that you have not done your homework.</p>

    <h2 id="mistakes">Mistakes to avoid</h2>
    <ul>
      <li><strong>Giving one exact number.</strong> A range gives you room to negotiate.</li>
      <li><strong>Starting with your floor.</strong> You will rarely get more than the first number you say.</li>
      <li><strong>Apologising for the number.</strong> State it calmly and stop talking.</li>
      <li><strong>Lying about current pay.</strong> It can cost you the offer at background verification.</li>
    </ul>

    <ProductNote>
      <p>Salary questions are easier when your number is already written down. <strong>InterviewWin</strong> builds its suggestions from the resume and notes you add, so put your researched range in your notes before the call. Prepare the rest with our <Link href="/blog/star-method-examples">STAR method examples</Link>.</p>
    </ProductNote>
  </>;
}

export const post: BlogPost = {
  slug: "salary-expectations-answer",
  title: "“What are your salary expectations?” How to answer, with India and US examples",
  seoTitle: "What Are Your Salary Expectations? How to Answer",
  description: "How to answer the salary expectations question without underselling yourself: research a range, understand CTC, and adapt answers for freshers and job switchers.",
  category: "Interview answers",
  keywords: ["what are your salary expectations answer", "salary expectations interview", "expected ctc answer", "how to answer salary expectations"],
  published: "2026-11-29",
  updated: "2026-12-25",
  readingMinutes: 5,
  summary: "Research the market range for the role and city before the interview, then give a range whose lower end is a little above your minimum. In India, say whether you mean CTC or fixed pay, answer honestly about your current CTC, and base your number on the new role, not just a fixed hike.",
  faq: [
    { question: "Should I give a salary range or one number?", answer: "A range. Keep its lower end slightly above the lowest offer you would accept, so there is room to negotiate." },
    { question: "What should a fresher say about salary expectations?", answer: "Show that you have researched the typical range for the role and city, say you are comfortable within it, and ask about the company’s budgeted range." },
    { question: "Is it okay to refuse to share my current CTC?", answer: "You can ask to focus on the new role, but many Indian companies verify current CTC with payslips. If you share it, be accurate, and base your expectation on market data for the new role." },
  ],
  Body,
};
