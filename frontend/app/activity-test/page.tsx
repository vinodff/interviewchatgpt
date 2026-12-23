import type { Metadata } from "next";
import { ActivityTestPage } from "@/components/activity-test/activity-test";
import "@/components/activity-test/activity-test.css";

export const metadata: Metadata = {
  title: "Window Activity Compatibility Test",
  robots: { index: false, follow: false },
};

/** Local controlled test page for observing focus, visibility, and fullscreen events. */
export default function Page() {
  return <ActivityTestPage />;
}
