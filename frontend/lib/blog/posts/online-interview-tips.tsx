import Link from "next/link";
import { Callout, CompareTable, ProductNote } from "@/components/blog/prose";
import type { BlogPost } from "../types";

function Body() {
  return <>
    <h2 id="day-before">The day before</h2>
    <ul>
      <li><strong>Install and update the call app</strong> the invite uses, and sign in. Updates love to start five minutes before a call.</li>
      <li><strong>Do a test call</strong> with a friend, using the same laptop, headphones and room you will use.</li>
      <li><strong>Set your display name</strong> to your full name as it appears on your resume.</li>
      <li><strong>Plan a backup:</strong> charge your phone, keep a mobile hotspot ready and save the interviewer’s email or phone number.</li>
    </ul>

    <h2 id="thirty-minutes">Thirty minutes before</h2>
    <ul>
      <li>Restart your laptop and close everything you do not need, especially apps that make sounds.</li>
      <li>Turn on Do Not Disturb so notifications do not pop up, particularly if you will share your screen.</li>
      <li>Keep a glass of water, your resume and a pen nearby.</li>
      <li>Join two or three minutes early. Not fifteen: you may land in the waiting room of the previous candidate’s interview.</li>
    </ul>

    <h2 id="audio">Audio matters more than video</h2>
    <p>An interviewer will forgive a grainy camera. They will not forgive having to ask you to repeat yourself. Use wired earphones with a mic or a decent headset, and test it in the app’s audio settings: your input level should move when you speak. Sit in the quietest room you have, with soft furnishings if possible, because bare rooms echo.</p>

    <h2 id="camera">Camera, light and background</h2>
    <ul>
      <li><strong>Camera at eye level.</strong> Put your laptop on a few books. Looking up at you from below is unflattering and distracting.</li>
      <li><strong>Light in front of you.</strong> Face a window or a lamp. A window behind you turns you into a silhouette.</li>
      <li><strong>Plain background.</strong> A tidy wall is better than a virtual background, which can flicker around your head.</li>
      <li><strong>Look at the camera</strong> when you make a key point, not at your own video.</li>
    </ul>

    <h2 id="apps">App-specific tips</h2>
    <CompareTable caption="Setting up each call app" head={["App", "Before the call", "During the call"]} rows={[
      ["Zoom", "Test your mic and speaker at zoom.us/test. Turn off “Join with video” if you want a moment to settle in.", "Use “Share screen”, then choose one window, not your whole desktop."],
      ["Microsoft Teams", "You can join from the browser without installing anything. Check Settings, then Devices, for the right mic.", "Turn on background blur rather than a virtual background if your room is messy."],
      ["Google Meet", "Use Chrome or Edge. Open the link early and check audio and video on the preview screen.", "Present “A window” or “A tab” instead of “Your entire screen”."],
    ]} />

    <Callout title="If the call drops">
      <p>Rejoin immediately using the same link. If that fails within a minute, switch to your hotspot and send a short message: “My connection dropped. I’m rejoining now, and you can also call me on [number].” Interviewers see this every day. Staying calm about it counts in your favour.</p>
    </Callout>

    <h2 id="answers">Preparing your answers</h2>
    <p>Set-up is half the job. The other half is having clear stories ready: start with a strong <Link href="/blog/tell-me-about-yourself-answer">“tell me about yourself”</Link>, prepare five <Link href="/blog/star-method-examples">STAR stories</Link>, and know your <Link href="/blog/salary-expectations-answer">salary range</Link> before you join.</p>

    <h2 id="after">After the call</h2>
    <p>Send a short thank-you email within a day: thank them for their time, mention one specific thing you discussed, and restate your interest in one sentence.</p>

    <ProductNote href="/download" cta="Get the desktop app">
      <p><strong>InterviewWin’s free desktop app</strong> for Windows and Mac hears the interviewer through your computer’s audio, so it works with Zoom, Teams and Google Meet even when you wear headphones. Use it only where the interview’s rules allow live assistance.</p>
    </ProductNote>
  </>;
}

export const post: BlogPost = {
  slug: "online-interview-tips",
  title: "Online interview tips: set up Zoom, Teams and Google Meet the right way",
  seoTitle: "Online Interview Tips for Zoom, Teams & Google Meet",
  description: "A practical checklist for video interviews on Zoom, Microsoft Teams and Google Meet: audio, camera, light, screen sharing and what to do if the call drops.",
  category: "Interview tips",
  keywords: ["online interview tips", "video interview tips", "zoom interview tips", "virtual interview tips", "teams interview tips"],
  published: "2026-11-29",
  updated: "2026-11-29",
  readingMinutes: 6,
  summary: "Test the call app, audio and internet the day before, using the same laptop, headphones and room. On the day, close noisy apps, turn on Do Not Disturb, put the camera at eye level with light in front of you, and share a single window rather than your whole screen. If the call drops, rejoin straight away and message the interviewer.",
  faq: [
    { question: "How can I test my audio before a Zoom interview?", answer: "Go to zoom.us/test to join a test meeting, and check that your microphone level moves when you speak and that you can hear the test sound." },
    { question: "Should I use a virtual background in an interview?", answer: "A tidy, plain real background is better. Virtual backgrounds can flicker around your head. Background blur is a reasonable middle ground." },
    { question: "What should I do if my internet drops during an interview?", answer: "Rejoin with the same link right away. If that fails, switch to a mobile hotspot and message the interviewer with a phone number they can call." },
    { question: "How early should I join an online interview?", answer: "Two or three minutes early. Joining much earlier can put you in the waiting room while the interviewer is still busy." },
  ],
  Body,
};
