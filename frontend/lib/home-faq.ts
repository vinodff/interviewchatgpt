import { FREE_MONTHLY_MINUTES, PAID_PLANS } from "./plans";
import type { FaqEntry } from "./seo";

export type HomeFaqEntry = FaqEntry & { link?: { href: string; label: string } };

function packList(): string {
  const packs = Object.values(PAID_PLANS).map(plan => `₹${plan.amountInr} for ${plan.minutes} minutes`);
  return `${packs.slice(0, -1).join(", ")} and ${packs[packs.length - 1]}`;
}

/**
 * The home page questions. The page renders them and sends the same text as FAQ structured data,
 * so the two can never drift apart. `browser` is the local-only preview build, which stores data differently.
 */
export function homeFaq(browser: boolean): HomeFaqEntry[] {
  return [
    { question: "What is InterviewWin?", answer: "InterviewWin is a real-time AI interview assistant. During a video interview it hears the question, draws on your resume and shows a short, clear answer on your screen in seconds, in the browser or in the desktop app for Windows and Mac." },
    { question: "When can I use live assistance?", answer: "Use it only in interviews and meetings where all participants have agreed to AI assistance and the organizer’s rules allow it. You confirm consent before capture starts." },
    { question: "How much does it cost?", answer: `Every account gets ${FREE_MONTHLY_MINUTES} free live minutes each month, with no card needed. After that, one-time packs cost ${packList()}. There is no subscription, and paid minutes never expire.` },
    {
      question: "Where is my information stored?",
      answer: browser
        ? "This version saves projects, readable source files, preferences, and opted-in session text in this browser on this device. It does not sync across devices. Clearing browser data removes it, so keep your original files."
        : "Your account stores uploaded sources and preferences. Session text is retained only when you choose to keep it. The app does not save raw audio recordings. Audio is processed live by the configured service.",
    },
    { question: "Can I use it on my phone?", answer: "Yes. Open Live interview in your mobile browser and choose Interview, Meeting or Group Discussion. Allow microphone access and put the phone near your laptop speaker. Keep the page open. For MCQ screenshots, use the Windows or Mac app." },
    { question: "Is there a desktop app?", answer: "Yes, for Windows and Mac. It keeps answers in a small window on top of your call, hears the interviewer through your computer’s audio, and can answer a question shown on your screen. It uses the same account and minutes as the website.", link: { href: "/download", label: "Download the desktop app" } },
    { question: "Will every answer be accurate?", answer: "AI can make mistakes. Review suggestions and source references, use your own judgment, and only make claims about experience you actually have." },
  ];
}
