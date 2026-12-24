import type { FaqEntry } from "./seo";

type SessionGuide = {
  title: string;
  label: string;
  heading: string;
  description: string;
  intro: string;
  exampleTitle: string;
  context: string;
  prompt: string;
  reply: string;
  takeaway: string;
  steps: readonly [string, string][];
  faq: readonly FaqEntry[];
  reading: readonly [string, string][];
};

export const sessionGuides = {
  "mobile-interview-assistant": {
    title: "AI Interview Assistant on Your Phone",
    label: "Mobile interview assistant",
    heading: "An AI interview assistant for your phone",
    description: "Run InterviewWin in your mobile browser while the interview plays on your laptop. Test the room mic, add a resume and practise follow-up questions.",
    intro: "Keep the call on your laptop and open InterviewWin on your phone. The phone’s microphone picks up questions from the room. You can read a suggested answer, ask for an example or switch to key points without installing an app.",
    exampleTitle: "A technical interview",
    context: "Software engineer · No resume attached",
    prompt: "What’s the difference between a process and a thread? Could you give me a quick example?",
    reply: "A process has its own memory space. Threads within that process share memory. For example, a browser can use one thread to handle clicks while another loads a page.",
    takeaway: "Try the follow-up “What could go wrong if both threads write to the same value?” Explain a race condition using a counter that two threads update at once.",
    steps: [
      ["Set up the sound", "Put the phone near the laptop speaker. In Live interview, select Interview and tap Test mic. Play a practice question at normal call volume and check that the input responds."],
      ["Choose the context", "Add the position. For questions about your work, select a resume or upload a readable copy. For general technical practice, you can leave it empty."],
      ["Practise the follow-up", "Confirm permission and start. Keep the page visible and the phone unlocked. Try Glance to see key points, or Example for a concrete explanation. End the session when you finish."],
    ],
    faq: [
      { question: "Can my phone hear a Zoom, Teams or Google Meet call through headphones?", answer: "A room microphone needs audible sound. If the interviewer is only in your headset, the phone cannot hear them. Use speakers in a private space with permission, or use supported system audio in the desktop app." },
      { question: "Can I run the call and the assistant on the same phone?", answer: "A mobile browser generally cannot access another app’s call audio. Calls and screen locks can interrupt the microphone. A separate device playing the call is the more reliable setup." },
      { question: "Can I practise without a resume?", answer: "Yes. Start with a technical question. For a question about your own experience, supply your project details and check each claim before using it." },
    ],
    reading: [["Self-introductions for freshers", "/blog/tell-me-about-yourself-answer"], ["How an interview copilot works", "/blog/ai-interview-assistant"], ["Online interview checklist", "/blog/online-interview-tips"]],
  },
  "ai-meeting-assistant": {
    title: "AI Meeting Assistant for Live Calls",
    label: "AI meeting assistant",
    heading: "An AI meeting assistant for live replies",
    description: "See what to say next on a client call or team meeting. Set a goal, practise a difficult question and get a suggested reply on your phone or desktop.",
    intro: "Meeting mode listens for questions and concerns during a call. It uses the goal you enter to suggest a reply you can say out loud. You decide which commitments to make.",
    exampleTitle: "A delivery deadline",
    context: "Goal · Agree on Friday’s checkout scope. Card payments and receipts are ready. Coupons and saved cards need more time.",
    prompt: "We only have two weeks before launch. What can you deliver by Friday, and what would you move to the second phase?",
    reply: "By Friday, I can deliver card payments and receipts. I’d move coupons and saved cards to the second phase.",
    takeaway: "If Friday is a target rather than a promise, say “We’re aiming for Friday. I’ll confirm once the payment tests pass.” The wording matters when a decision is still open.",
    steps: [
      ["Describe the decision", "Choose Meeting. In the goal field, name the outcome, what you know and what still needs approval. Leave out confidential client details."],
      ["Identify your role", "A project lead can agree on priorities. An engineer might need to check an estimate first. Enter your role so the suggested reply fits your authority."],
      ["Listen through the question", "With everyone’s permission, test your microphone and start. If a speaker pauses, wait for their last condition before using a suggestion. Check dates and prices against your own notes."],
    ],
    faq: [
      { question: "How is this different from an AI meeting note taker?", answer: "Meeting mode focuses on what to say during a conversation. For example, you can use a question about a deadline to clarify scope while everyone is still on the call." },
      { question: "What should I enter before a sales call?", answer: "Try “The customer wants a discount. I can offer a smaller pilot and need approval for any price change. My goal is to agree on a pilot date.” Replace those limits with your own." },
      { question: "Can I use it with Google Meet, Zoom or Teams?", answer: "Yes, when participants and the meeting rules allow it. On a phone, the room mic needs to hear the other device’s speaker. The desktop app also supports system audio on Windows and supported Macs." },
    ],
    reading: [["Set up audio on your phone", "/mobile-interview-assistant"], ["Turn detection in a group discussion", "/ai-group-discussion-assistant"], ["Microphone help", "/help"]],
  },
  "ai-group-discussion-assistant": {
    title: "AI Group Discussion Assistant for GD Practice",
    label: "AI group discussion assistant",
    heading: "An AI group discussion assistant that follows your turn",
    description: "Practise a placement GD with English and Telugu speakers. See how InterviewWin recognises your name or candidate number and suggests a reply to the group.",
    intro: "Group Discussion mode follows the conversation and looks for a direct invitation to speak. Set your spoken name or candidate number. When the group calls on you, InterviewWin can suggest a point that builds on what someone just said.",
    exampleTitle: "A bilingual placement GD",
    context: "Candidate 4 · English + Telugu · The group is discussing virtual field trips.",
    prompt: "“కానీ అందరికీ ఆ టూల్స్ అందుబాటులో ఉండవు కదా?” A participant asks whether everyone has access. The moderator follows up, “Candidate four, how would you deal with unequal access?”",
    reply: "I’d make sure virtual trips are an option, not a requirement, and offer an equivalent classroom activity for students without reliable devices or internet. Schools can also provide shared devices and download materials in advance so access doesn’t determine who gets to participate.",
    takeaway: "In our Android browser test the first comment kept the app in Listening. The invitation to candidate four changed the cue to Your turn. The suggestion took another 12.45 seconds. That timing came from one recorded test and can vary.",
    steps: [
      ["Tell it who you are", "Choose Group Discussion. Enter the name the moderator will use, other spellings if needed and your candidate number. Add the topic so there is context before anyone speaks."],
      ["Set the languages", "For a mixed discussion choose English + Telugu under Spoken languages. Choose the answer language separately. Test the room microphone from the farthest seat."],
      ["Choose how to join", "With permission, start the discussion. Wait when another participant is called. If the floor is open, tap My turn and choose Build on it, Counterpoint or Summarize. Read the room before speaking."],
    ],
    faq: [
      { question: "How does InterviewWin know it is my turn?", answer: "It looks for cues in the transcript, such as someone asking for your opinion by name or number. A mention alone is different from an invitation. You can also choose My turn yourself." },
      { question: "What if two people speak at once?", answer: "A shared microphone can miss a name or merge voices. Wait for a clear pause, check the transcript and use My turn if the invitation was missed. You can also choose manual turn detection." },
      { question: "Can I practise a GD for campus placements?", answer: "Yes. Ask classmates to take turns as moderator and participants. Use one topic for opening, disagreement and summary rounds. For assessed rounds, check the rules and get everyone’s permission first." },
    ],
    reading: [["Group discussion topics with sample answers", "/blog/group-discussion-topics"], ["Practise a meeting reply", "/ai-meeting-assistant"], ["Prepare your introduction", "/blog/tell-me-about-yourself-answer"]],
  },
  "ai-mcq-solver": {
    title: "AI MCQ Solver from Screenshots for Practice",
    label: "AI MCQ solver",
    heading: "Solve practice MCQs from a screenshot",
    description: "Use InterviewWin’s desktop AI MCQ solver to read multiple-choice questions from a screenshot. Check the selected option and reasoning with practice examples.",
    intro: "Open a permitted practice quiz on Windows or Mac. InterviewWin reads the question and choices on your screen, then suggests an option with a short reason. Try the practice questions below before checking the answers.",
    exampleTitle: "A placement aptitude question",
    context: "A jacket costs ₹1,000. The shop raises the price by 20% and then discounts the new price by 20%.",
    prompt: "What is the final price? A. ₹800   B. ₹960   C. ₹1,000   D. ₹1,040",
    reply: "B. ₹960 — The higher price is ₹1,200 and the discount is ₹240, leaving ₹960.",
    takeaway: "The two percentages have different bases. To check another example, multiply the starting price by 1.2 and then by 0.8. The result is 96% of the original.",
    steps: [
      ["Open a practice question", "In the desktop app choose MCQ test. Check the test rules, confirm permission and start. This mode reads the screen and does not need a microphone."],
      ["Capture all the choices", "Keep the question, answer labels and any diagram visible. If a passage spans several screens, use Add screen as you scroll, then select Analyze."],
      ["Check the reasoning", "Match the option text to the original question. Check for words such as “except” or “select all”. If part of the image was unclear, capture a legible version before accepting an answer."],
    ],
    faq: [
      { question: "Can I use the screenshot solver in a mobile browser?", answer: "MCQ test is a desktop feature. You can work through the examples on this page on any phone. The browser app supports Interview, Meeting and Group Discussion." },
      { question: "How are MCQ minutes counted?", answer: "Each answered screenshot uses one interview minute. The MCQ session has no running microphone timer. Opening the worked examples here uses no minutes." },
      { question: "Can it explain more than one question?", answer: "Yes. When several questions are readable, the app can return the selected options and a reason for each in screen order. Verify the numbering and any multiple-answer instructions." },
    ],
    reading: [["Download the desktop app", "/download"], ["Check minute packs", "/plans"], ["Practise a placement group discussion", "/blog/group-discussion-topics"]],
  },
} as const satisfies Record<string, SessionGuide>;

export type SessionSlug = keyof typeof sessionGuides;
export const sessionSlugs = Object.keys(sessionGuides) as SessionSlug[];
export function isSessionSlug(value: string): value is SessionSlug {
  return Object.hasOwn(sessionGuides, value);
}
