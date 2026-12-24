import type { Metadata } from "next";
import { headers } from "next/headers";
import { DesktopDownloadPage } from "@/components/desktop-download-page";
import { JsonLd } from "@/components/json-ld";
import { desktopPlatformFrom } from "@/lib/desktop-download";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";

const title = "AI Interview Assistant App for Windows & Mac";
const description = "Download InterviewWin for Windows 10 or 11 and macOS 13 or later. Get live interview and meeting replies, group discussion cues and MCQ screenshot explanations.";

export const metadata: Metadata = pageMetadata({ title, description, path: "/download" });

export default async function Page() {
  const requestHeaders = await headers();
  return <>
    <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Desktop app", path: "/download" }])} />
    <DesktopDownloadPage platform={desktopPlatformFrom(requestHeaders.get("user-agent"), requestHeaders.get("sec-ch-ua-platform"))} />
  </>;
}
