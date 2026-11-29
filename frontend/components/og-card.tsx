import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

/**
 * The 1200×630 card shown when a page is shared (WhatsApp, LinkedIn, X, Slack).
 * Satori renders it, so every element with more than one child is display:flex, and
 * text avoids glyphs the bundled font lacks (such as the rupee sign).
 */
export function ogCard({ eyebrow, title, footer }: { eyebrow: string; title: string; footer: string }): ImageResponse {
  const titleSize = title.length > 70 ? 54 : title.length > 45 ? 62 : 72;
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", background: "linear-gradient(135deg, #0f2a22 0%, #173d32 55%, #1f5546 100%)", color: "#eef5ea", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 5, width: 64, height: 64, padding: "14px 12px", borderRadius: "18px 18px 18px 6px", background: "#15675b", justifyContent: "center" }}>
          {[14, 26, 36, 22, 30].map((height, index) => <div key={index} style={{ width: 6, height, borderRadius: 3, background: "#8fe0bd" }} />)}
        </div>
        {/* One text node: Satori puts a gap between sibling inline elements, which would read "Interview Win". */}
        <div style={{ display: "flex", fontSize: 36, letterSpacing: -1 }}>InterviewWin</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        <div style={{ display: "flex", fontSize: 22, fontWeight: 700, letterSpacing: 3, color: "#8fe0bd", textTransform: "uppercase" }}>{eyebrow}</div>
        <div style={{ display: "flex", fontSize: titleSize, fontWeight: 700, lineHeight: 1.1, letterSpacing: -2, maxWidth: 1000 }}>{title}</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 24, color: "#b9d8c8" }}>
        <div style={{ display: "flex" }}>{footer}</div>
        <div style={{ display: "flex", color: "#8fe0bd" }}>interviewwin.live</div>
      </div>
    </div>,
    OG_SIZE,
  );
}
