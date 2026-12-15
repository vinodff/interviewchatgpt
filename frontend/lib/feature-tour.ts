/**
 * The home page feature tour: one short muted clip of the real app per feature, in the order a
 * visitor meets them. Clips and posters live in public/features/<id>.mp4 and .webp.
 */
export type TourFeature = { id: string; kicker: string; title: string; text: string };

export const TOUR_FEATURES: readonly TourFeature[] = [
  { id: "live", kicker: "Live answers", title: "Answers the moment the question ends.", text: "It listens to the interviewer and puts a clear, confident answer on your screen in about a second. No typing, no switching tabs." },
  { id: "resume", kicker: "Your resume", title: "Every answer sounds like you.", text: "Add your resume, the job description and your project notes, then pick the company and role. Answers draw on your real experience, not a generic script." },
  { id: "coding", kicker: "Coding rounds", title: "One shortcut. Problem solved.", text: "Press Ctrl+Alt+A and it reads the problem on your screen: the approach, clean code, and time and space complexity, in seconds." },
  { id: "mcq", kicker: "Online tests & MCQs", title: "Every question, with the reason.", text: "MCQ mode answers every question on your screen with a one-line reason. Long question? Add up to 8 screenshots and it reads them all together." },
  { id: "undetectable", kicker: "Screen share", title: "Undetectable on screen share.", text: "The desktop app stays out of screen shares and recordings. The interviewer sees your call; only you see the answers." },
  { id: "memory", kicker: "Memory & Think mode", title: "Follow-ups that build on what you said.", text: "It remembers the whole conversation, so follow-up answers stay consistent. Think mode gives structured answers for system design and tough technical rounds." },
  { id: "meeting", kicker: "Meetings", title: "Know what to say to close the deal.", text: "Tell it your goal, like closing a client deal. When the other side raises a concern, it suggests exactly what to say next." },
  { id: "bubble", kicker: "Simple by design", title: "One simple screen. One tiny bubble.", text: "Pick Interview, Meeting or MCQ test and start. When you don't need it, the app shrinks to a small round logo; click it to open everything again." },
  { id: "devices", kicker: "Anywhere", title: "Desktop, browser or phone.", text: "Use the Windows app, run it in your browser, or keep your phone beside the laptop. Works with Zoom, Google Meet, Microsoft Teams, HackerRank and more." },
];

/** Where every "try it" button on the home page leads: a new free account. */
export const SIGNUP_HREF = "/interview?signup=1";
/** The free plan, as the plans grant it: live minutes every month, no card. */
export { FREE_MONTHLY_MINUTES } from "./plans";
