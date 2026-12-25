import { FREE_MONTHLY_MINUTES, PAID_PLANS } from "./plans";

export const supportEmail = "vcontenthelper@gmail.com";
export const supportPhone = "+91 80192 38515";
export const businessName = "InterviewWin Live";
export const businessAddress = "1-264, Laku Peta, Sakhinetipalli Laku, Sakhinetipalli, VTC: Sakhinetipalle, District: East Godavari, State: Andhra Pradesh, PIN Code: 533251, India";
export const businessAddressLines = [
  "1-264, Laku Peta, Sakhinetipalli Laku",
  "Sakhinetipalli, VTC: Sakhinetipalle",
  "District: East Godavari, State: Andhra Pradesh",
  "PIN Code: 533251, India",
] as const;
export const businessHours = "Monday – Saturday, 9:00 AM – 6:00 PM IST";
export const refundTurnaround = "5 to 7 working days";

/** Page <title> (before the " | InterviewWin" suffix) and meta description. The visible headings live in components/site-pages.tsx. */
export const sitePages = {
  features: { title: "AI Interview, Meeting, GD and MCQ Features", description: "Compare InterviewWin’s live interview, meeting and group discussion modes for browsers and desktop, plus screenshot-based MCQ practice on Windows and Mac." },
  "how-it-works": { title: "How the AI Interview Assistant Works", description: "Add your resume, choose your answer style and start: InterviewWin hears the question and shows a clear answer in seconds. A three-step walkthrough." },
  plans: { title: `Pricing: AI Interview Assistant from ₹${PAID_PLANS.starter.amountInr}`, description: `Get ${FREE_MONTHLY_MINUTES} free live minutes every month without a card. One-time interview packs start at ₹${PAID_PLANS.starter.amountInr} for ${PAID_PLANS.starter.minutes} minutes. Pay by UPI or card. Paid minutes never expire.` },
  about: { title: "About", description: "Why we’re building a calmer, more thoughtful way to bring your experience into a conversation." },
  help: { title: "Help Center & FAQ", description: "Answers about getting started, microphone permissions, the desktop app for Windows and Mac, resume sources, billing and your data." },
  contact: { title: "Contact Us", description: "Get help with InterviewWin, locate our registered office, or speak with our team." },
  privacy: { title: "Privacy Policy", description: "Understand how InterviewWin handles your sources, audio, session text, and account information." },
  terms: { title: "Terms & Conditions", description: "Read the conditions and terms for responsible use of InterviewWin Live." },
  "refund-policy": { title: "Refunds & Cancellations", description: "Review our transparent cancellation terms, refund eligibility, and 5-to-7 day refund turnaround." },
  "shipping-policy": { title: "Shipping & Delivery Policy", description: "Learn how InterviewWin delivers digital SaaS software and live minute credits instantly online." },
} as const;

export type SitePage = keyof typeof sitePages;
export function isSitePage(slug: string): slug is SitePage { return Object.hasOwn(sitePages, slug); }

export const helpItems = [
  { id: "modes", category: "Getting started", question: "Which session mode should I choose?", answer: "Choose Interview for questions about your work, Meeting for suggestions based on a call goal, or Group Discussion to follow the conversation until someone calls on you. Use MCQ test in the desktop app for permitted screenshot questions. On a phone, keep the browser open and place the microphone near the speaker." },
  { id: "getting-started", category: "Getting started", question: "How do I start my first interview?", answer: "Select Start live interview and sign in. Add your resume in Resume & projects if you want personalized answers. On the Live interview screen, choose your audio source, confirm everyone agrees to AI assistance, and select Start live interview. Your microphone stays off until you start and allow browser access." },
  { id: "sources", category: "Getting started", question: "What resume or project files can I add?", answer: "Start with your resume and notes about projects you have worked on. Text-based PDFs, text files, Markdown, and supported source files are good starting points. The upload screen lists the formats available in your version. Only add files you have permission to share for AI processing." },
  { id: "microphone", category: "Audio & devices", question: "Why can’t the website hear me?", answer: "Allow microphone access in your browser’s site settings and check your selected input device. Use HTTPS or localhost. Check that your device microphone is not muted or occupied by another app. Stop the session, refresh if needed, and try again. Never send your password or API key when asking for help." },
  { id: "mobile", category: "Audio & devices", question: "Can I use it on my phone?", answer: "Yes. Use a compatible mobile browser and keep the page in the foreground during capture. The answer pane and controls scroll independently. Mobile browsers generally cannot capture audio directly from another app. Headphones, screen locks, calls, or browser suspension can interrupt what the microphone hears." },
  { id: "meeting-audio", category: "Audio & devices", question: "Can I capture a meeting tab?", answer: "When shared-tab audio is available, desktop Chrome or Edge may let you select a browser tab and enable Share audio. This depends on your account and browser. A microphone can only capture audible room sound; it does not grant access to another app’s audio. To hear a meeting app such as Zoom or Teams directly, use the desktop app on Windows, or on a Mac with macOS 15 or later." },
  { id: "desktop-app", category: "Desktop app", question: "Is there a desktop app?", answer: "Yes. InterviewWin for Windows 10 or 11 and macOS 13 or later is a free download from the Download page. It keeps answers in a small window on top of your call, hears the interviewer through your computer’s audio as well as your microphone, and can answer a question shown on your screen. It uses the same account, minutes, and past sessions as the website." },
  { id: "desktop-install", category: "Desktop app", question: "How do I install the desktop app?", answer: "On Windows, open InterviewWin-Windows-Setup.exe from Downloads. Your browser may show a generic icon until Windows trusts the file. If the purple “Windows protected your PC” screen appears, choose More info, then Run anyway. After install, InterviewWin is in the Start menu with the green wave icon. On a Mac, open InterviewWin-Mac.dmg and drag InterviewWin into Applications. If macOS says it can’t check the app, go to System Settings, then Privacy & Security, and choose Open Anyway. Then sign in with your InterviewWin account." },
  { id: "desktop-audio", category: "Desktop app", question: "Why can’t the desktop app hear the interviewer?", answer: "In audio setup, play some sound and check that the System meter moves. On a Mac with macOS 15 or later, macOS asks which screen to share when you start: turn on audio sharing so the interviewer’s voice is heard. Older Macs can’t share system audio, so play the call through your speakers and the microphone will hear it. If nothing is heard, allow Microphone and Screen Recording for InterviewWin in System Settings, then Privacy & Security." },
  { id: "answer-style", category: "Getting started", question: "How do I change the answers and reading style?", answer: "Open My profile or Answer options. Choose your answer format, language level, length, text size, and reading preferences. Saved answer preferences apply to the next question. Reading guide preferences can apply immediately without restarting capture." },
  { id: "consent", category: "Privacy & access", question: "Do I need permission from the other participants?", answer: "Yes. Everyone must agree to live AI assistance, and the organizer’s interview or meeting rules must allow it. Confirm permission before you start. InterviewWin does not bypass browser capture indicators or other people’s rules." },
  { id: "storage", category: "Privacy & access", question: "Where are my files and conversations saved?", answer: "The browser version saves files, preferences, and interview text on your device. Clearing site data removes them; they do not sync across devices. Account-based access stores your saved data with the service. The app does not save audio recordings. Relevant content is sent to AI services for processing. See the Privacy policy for details." },
  { id: "delete", category: "Privacy & access", question: "How do I remove my data?", answer: "Remove sources and retained sessions from Resume & projects and Past interviews. Browser users can also clear this site’s storage, which permanently removes saved data on this device. In an account, account deletion is available in My profile. Manage any active subscription before deleting your account. Contact support for questions about data requests." },
  { id: "billing", category: "Privacy & access", question: "Where can I see plan limits or manage billing?", answer: "Accounts show current allowances in Plans & billing. If subscriptions are available, the checkout shows the price and terms before you subscribe. The billing portal manages an existing subscription. Preview versions do not offer subscriptions. AI service quotas may still apply." },
] as const;
