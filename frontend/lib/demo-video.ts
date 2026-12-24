/** The product demo on YouTube, shown in the home hero and described to search engines. */
export const DEMO_VIDEO = {
  id: "lPIeIPc7U8M",
  title: "InterviewWin: Real-Time AI Interview Assistant | Full Demo",
  description: "See InterviewWin answer a live interview from your resume, solve a coding round from a screenshot, answer an online MCQ test, and suggest what to say next in a client meeting.",
  caption: "Watch the full demo: live answers, coding rounds and MCQ tests",
  duration: "1:41",
  isoDuration: "PT1M41S",
  uploadDate: "2026-12-13T07:44:49Z",
  poster: "/demo-video-poster.webp",
} as const;

/** Window events: a "watch the demo" button asks the hero video to play; the video says when it starts. */
export const PLAY_DEMO_EVENT = "iw:play-demo";
export const DEMO_STARTED_EVENT = "iw:demo-started";

export const demoVideoWatchUrl = () => `https://www.youtube.com/watch?v=${DEMO_VIDEO.id}`;
export const demoVideoEmbedUrl = () => `https://www.youtube.com/embed/${DEMO_VIDEO.id}`;

/** The complete tutorial on YouTube, shown on /download. Chapters start at the video's own timestamps. */
export const TUTORIAL_VIDEO = {
  id: "LzhGBtW1-Jo",
  title: "InterviewWin Live: Complete Tutorial (Website + Desktop App)",
  duration: "9:44",
  poster: "/tutorial-video-poster.webp",
  chapters: [
    { at: "2:19", title: "Install on your laptop" },
    { at: "3:18", title: "Set up a session" },
    { at: "4:51", title: "Live answers" },
    { at: "5:53", title: "Screen questions and coding" },
    { at: "7:17", title: "Debug a code repository" },
    { at: "8:22", title: "Keyboard shortcuts" },
  ],
} as const;

/** "2:19" as seconds, for YouTube's start parameter. */
export const videoSeconds = (at: string) => at.split(":").reduce((total, part) => total * 60 + Number(part), 0);
