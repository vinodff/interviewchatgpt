import type { Metadata } from "next";
import { PracticeTest } from "@/components/practice-test/practice-test";
import "@/components/practice-test/practice-test.css";

export const metadata: Metadata = {
  title: "Practice test · proctored mode",
  description: "A timed practice test that warns when you switch tabs, leave the window or exit fullscreen, like a proctored online exam.",
  robots: { index: false, follow: false },
};

/** A proctored practice test: window blur/focus, Page Visibility and Fullscreen checks, all in the browser. */
export default function Page() {
  return <PracticeTest />;
}
