import Link from "next/link";
import { Callout, ProductNote, SampleAnswer } from "@/components/blog/prose";
import type { BlogPost } from "../types";

const topics = [
  {
    question: "Should students use AI for assignments?",
    opening: "I’d separate getting feedback from submitting an answer. If I ask AI why my code fails, I still have to understand the fix. I’d allow that use and ask students to explain one change they made.",
    challenge: "How would a single teacher check a class of sixty?",
    reply: "That’s a fair limit. Each student could submit a short before-and-after example, and the teacher could discuss a few of them in class. Everyone would still have to show their thinking.",
  },
  {
    question: "Can virtual field trips replace school visits?",
    opening: "A virtual museum tour can bring a collection into a classroom that could never pay for the trip. I’d use it before a local visit so students arrive with questions they want to investigate.",
    challenge: "What about students without reliable internet at home?",
    reply: "I’d make the classroom the default place to join. A teacher could download a few exhibits in advance and offer a printed activity that tests the same observation skill.",
  },
  {
    question: "Should a fresher start in the office or work remotely?",
    opening: "For my first month, I’d prefer some office time. Watching how a teammate investigates a failed release would teach me things I might never think to ask in a scheduled call.",
    challenge: "What if the best mentor works in a different city?",
    reply: "Then I’d prioritise time with the mentor. Two short pairing sessions a week and a place to ask small questions could be more useful than sitting beside an unrelated team.",
  },
  {
    question: "Should companies hire for skills or degrees?",
    opening: "For a junior analyst, I’d start with a small data task. Ask candidates to find one pattern and explain a limitation. That tells us how they’ll work with the information a manager gives them.",
    challenge: "Is a take-home test fair to someone with a full-time job?",
    reply: "I’d keep the exercise short, share the scoring criteria and offer a choice of time slots. I’d also use fictional data so the candidate’s work can’t become an unpaid client deliverable.",
  },
  {
    question: "Is going completely cashless practical?",
    opening: "Paying by phone is convenient for a busy shop. The hard case is a payment that stays pending while customers queue. I’d judge the system by what happens to both sides at that moment.",
    challenge: "Would keeping cash defeat the purpose of digitising payments?",
    reply: "Digital payments can still be the first choice. Keeping a fallback for a network outage or a customer without a phone makes it easier for a shop to keep serving people.",
  },
  {
    question: "Should colleges make internships compulsory?",
    opening: "I’d require a practical project with feedback. An internship is a good way to get that experience, provided students can actually find a placement and afford to attend.",
    challenge: "Would a college project carry the same value?",
    reply: "It could if someone outside the team sets the requirements. For example, a student group could improve the library catalogue and show what changed after librarians tested it.",
  },
  {
    question: "Can a four-day workweek work for customer support?",
    opening: "I’d test staggered days off so customers still receive support throughout the week. I’d compare unresolved tickets and staff overtime before deciding whether to expand the trial.",
    challenge: "Would extra handovers create more mistakes?",
    reply: "That’s the risk I’d track. Every open issue should have a named owner and a next action. A rise in repeat calls would be a reason to adjust the schedule.",
  },
  {
    question: "Should phones be allowed in classrooms?",
    opening: "I’d keep phones away during explanations and bring them out for a specific task, like photographing the results of a lab experiment. The rule is easier to follow when the purpose is clear.",
    challenge: "What about students who use a phone for accessibility?",
    reply: "The rule should allow assistive use throughout the lesson. A student who relies on captions should be able to participate without explaining that need to the whole class.",
  },
];

function Body() {
  return <>
    <p>Practise a single skill per round. Choose an <Link href="/blog/how-to-start-a-group-discussion">opening line</Link>, then let a partner challenge you. Try <Link href="/blog/how-to-disagree-in-a-group-discussion">disagreeing without interrupting</Link> and finish with a <Link href="/blog/group-discussion-summary">balanced summary</Link>.</p>
    <h2>How to start a group discussion in a placement round</h2>
    <p>Pick one decision the group can make. For the first topic, that decision could be what help a teacher should allow. State your view, explain one consequence and invite a different perspective. Leave the next person a question they can actually answer.</p>
    <Callout title="A six-minute practice round">
      <p>Give everyone 30 seconds to prepare. Let one person open for 30 seconds. Spend four minutes testing examples and objections. Use the last minute to agree on a summary. Rotate the opener and the person who summarises.</p>
    </Callout>
    <h2>Eight GD topics with answers and counterpoints</h2>
    <ol>{topics.map(({ question }, i) => <li key={question}><a href={`#topic-${i + 1}`}>{question}</a></li>)}</ol>
    {topics.map(({ question, opening, challenge, reply }, i) => <section key={question}>
      <h3 id={`topic-${i + 1}`}>{i + 1}. {question}</h3>
      <SampleAnswer label="Opening point"><p>“{opening}”</p></SampleAnswer>
      <p><strong>Another participant asks</strong> “{challenge}”</p>
      <p><strong>You could respond</strong> “{reply}”</p>
    </section>)}
    <h2>How to enter a GD when others are already speaking</h2>
    <p>Wait for the speaker to finish. Refer to the part of their idea you want to develop. If someone has already made your point, add a condition or an example.</p>
    <ul>
      <li><strong>Build on a point.</strong> “I’d like to take the mentoring example one step further. Who would a new hire ask when the mentor is away?”</li>
      <li><strong>Disagree politely.</strong> “I agree that a practical task is useful. My concern is how much unpaid time we’re asking candidates to give.”</li>
      <li><strong>Recover after an interruption.</strong> “Please finish. I’ll come back to the question about access.”</li>
    </ul>
    <h2>How to conclude a group discussion</h2>
    <p>Name one point of agreement, one unresolved issue and a practical next step. Only claim agreement if the group actually reached it.</p>
    <SampleAnswer label="Closing the discussion on AI in education">
      <p>“We agreed that students should be able to explain their work. We had different views on how much AI help to allow and how teachers could check it. A small trial with a short reflection on each assignment could help us see whether the approach is practical.”</p>
    </SampleAnswer>
    <ProductNote href="/ai-group-discussion-assistant" cta="See GD mode">
      <p>Practising with friends? With everyone’s permission, try a name or candidate-number handoff in InterviewWin. Check whether your next point responds to the previous speaker. For the interview round, prepare a <Link href="/blog/tell-me-about-yourself-answer">short self-introduction</Link>.</p>
    </ProductNote>
  </>;
}

export const post: BlogPost = {
  slug: "group-discussion-topics",
  title: "8 group discussion topics with sample answers for placements",
  seoTitle: "8 Group Discussion Topics with Answers for Placements",
  description: "Practise eight GD topics for campus placements with opening lines, objections, follow-up answers and a sample conclusion. Includes AI in education and remote work.",
  category: "Interview tips",
  keywords: ["group discussion topics", "GD topics with answers", "campus placement GD", "how to start a group discussion"],
  published: "2026-12-24",
  updated: "2026-12-25",
  readingMinutes: 6,
  summary: "Start a group discussion with a clear opinion and a concrete example. Then listen for a point you can build on or question. Each practice topic below includes an opening, an objection and a possible reply so you can rehearse with a partner.",
  faq: [
    { question: "Which GD topic is good for freshers?", answer: "Start with internships, AI in assignments or remote work. Choose a topic where you can give a specific example from college or a project and explain a downside." },
    { question: "Do I have to speak first?", answer: "No. If someone else opens, listen for a missing example or an assumption worth checking. A relevant follow-up can move the discussion forward." },
    { question: "What if I do not know the topic?", answer: "Listen for how others define it. Ask a short clarifying question, then test one claim against a familiar example. Avoid making up figures." },
  ],
  Body,
};
