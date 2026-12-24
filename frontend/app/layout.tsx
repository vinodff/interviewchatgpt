import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { ReferralCapture } from "@/components/referral/referral-capture";
import { MetaPixel } from "@/components/meta-pixel";
import { DEFAULT_DESCRIPTION, DEFAULT_OG_IMAGE, DEFAULT_TITLE, SITE_NAME, SITE_URL } from "@/lib/seo";

/**
 * Site-wide defaults. No canonical or og:url here: children inherit them, which would point every page
 * at the home page. Each public page sets its own through pageMetadata() in lib/seo.ts.
 */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: DEFAULT_TITLE, template: `%s | ${SITE_NAME}` },
  description: DEFAULT_DESCRIPTION,
  applicationName: SITE_NAME,
  icons: { apple: "/desktop-app-icon.png" },
  keywords: ["ai interview assistant", "interview copilot", "ai interview helper", "real time interview assistant", "ai interview answer generator", "live interview assistant"],
  openGraph: { title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, siteName: SITE_NAME, type: "website", locale: "en_IN", images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: DEFAULT_TITLE }] },
  twitter: { card: "summary_large_image", title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, images: [DEFAULT_OG_IMAGE] },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  // Paste the token from Google Search Console / Bing Webmaster Tools into these env vars to verify ownership.
  verification: {
    ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : {}),
    ...(process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } } : {}),
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `if(typeof window!=="undefined"&&window.location.hostname.includes("frontend-blush-pi-24.vercel.app")){window.location.replace("https://www.interviewwin.live"+window.location.pathname+window.location.search+window.location.hash);}`,
          }}
        />
      </head>
      <body>
        <ReferralCapture />
        <MetaPixel />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
