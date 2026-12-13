"use client";
import { useCallback, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, AudioLines, RotateCcw } from "lucide-react";
import { DesktopBubble } from "@/components/desktop/desktop-bubble";
import { DesktopHeader } from "@/components/desktop/desktop-header";
import { DesktopHome } from "@/components/desktop/desktop-home";
import { DesktopLiveOverlay, OVERLAY_WIDTH, type OverlayPreview } from "@/components/desktop/desktop-live";
import { minutesLabel } from "@/components/desktop/desktop-ui";
import type { SessionStats } from "@/lib/desktop-answers";
import type { SplitStops } from "@/lib/demo-compare";
import { demoEndNotice } from "@/lib/desktop-demo";
import { DEFAULT_SETUP, type DesktopSetup } from "@/lib/desktop-setup";
import type { User } from "@/lib/types";
import { CompareSplit } from "./compare-split";
import { DemoCall } from "./demo-call";
import { DemoPointer } from "./demo-pointer";
import { FrameBadges } from "./frame-badges";
import { useAutoplay } from "./use-autoplay";
import { useDemoLive } from "./use-demo-live";
import { COMPACT_BELOW_PX, ENGAGED, useStageWidth, useVisibleShare, VISIBLE } from "./use-stage";
import "@/components/desktop/desktop.css";
import "./desktop-demo.css";

/**
 * The home page preview of the desktop app: the app's real window components over a sample video
 * call, playing a scripted session. A line the visitor can drag compares the screen as the
 * interviewer sees it (the window is hidden from screen share) with what the visitor sees.
 * It starts on its own once it is in view; any click hands control to the visitor.
 * Nothing is recorded and nothing is sent anywhere.
 */
type View = "launch" | "home" | "live" | "hidden";
type Layout = {
  width: number; height: number; compact: boolean;
  overlayWidth: number; overlayLeft: number; overlayTop: number;
  preview: OverlayPreview;
  split: SplitStops;
};

/**
 * Design sizes, scaled to fit the page. The wide call is exactly 16:9, like the clip. The window sits
 * right of where the line rests, below the call's top bar (the side labels live there). The
 * transcript stays closed, as in the app: the caption under the toolbar shows the line being said.
 * The answer card starts slightly see-through (its Opacity setting).
 */
const WIDE: Layout = {
  width: 1180, height: 768, compact: false, overlayWidth: OVERLAY_WIDTH.initial, overlayLeft: 432, overlayTop: 58,
  preview: { transcriptOpen: false, bodyHeight: 250, textScale: 100, opacity: 85 },
  split: { rest: 33, peek: 86, labelRoom: 22 },
};
const COMPACT: Layout = {
  width: 640, height: 860, compact: true, overlayWidth: 616, overlayLeft: 12, overlayTop: 54,
  preview: { transcriptOpen: false, bodyHeight: 270, textScale: 130, opacity: 88 },
  split: { rest: 0, peek: 88, labelRoom: 42 },
};
const EDGE = 12;

const DEMO_USER: User = { id: "demo", email: "", name: "You", plan: "pro", github_username: "", profile: {}, minutes_used: 18, minute_limit: 60 };
const DEMO_SETUP: DesktopSetup = { ...DEFAULT_SETUP, company: "Acme", role: "Software Engineer" };
const noop = () => undefined;

function platformName(): string {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent) ? "darwin" : "win32";
}

export function DesktopDemo() {
  const router = useRouter();
  const [stageRef, stageWidth] = useStageWidth();
  const [rootRef, visibleShare] = useVisibleShare();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>("launch");
  /** Set by the visitor's first click inside the preview: from then on, it never plays on its own. */
  const [takenOver, setTakenOver] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notice, setNotice] = useState("");
  const [requestedWidth, setRequestedWidth] = useState<number | null>(null);
  /** Each run mounts a fresh overlay, so its toggles (Hold, Auto answer, muted sources) match the restarted script. */
  const [run, setRun] = useState(0);
  const layout = stageWidth && stageWidth < COMPACT_BELOW_PX ? COMPACT : WIDE;
  // The stage keeps the canvas's aspect ratio, so one factor fits it exactly (0 until measured).
  const scale = stageWidth / layout.width;
  const overlayWidth = Math.min(requestedWidth ?? layout.overlayWidth, layout.width - layout.overlayLeft - EDGE);

  const onEnded = useCallback((stats: SessionStats) => {
    setView("home"); setCollapsed(false);
    setNotice(demoEndNotice(stats));
  }, []);
  const demo = useDemoLive({ paused: visibleShare < VISIBLE, onEnded });

  /** Also restarts a running session: the script begins again from the top. */
  function start() { setNotice(""); setRequestedWidth(null); setRun(value => value + 1); setView("live"); demo.begin(); }
  function buyMinutes() { document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth", block: "start" }); }
  function takeOver(event: ReactPointerEvent<HTMLDivElement>) {
    // Moving the comparison line is not taking over: the session still starts on its own.
    if (takenOver || (event.target instanceof Element && event.target.closest(".dw-split-handle"))) return;
    setTakenOver(true);
    if (view === "launch") setView("home");
  }

  const autoplay = useAutoplay({
    armed: visibleShare >= ENGAGED && !takenOver && (view === "launch" || view === "home") && scale > 0,
    canvas: canvasRef,
    onOpen: () => setView(current => current === "launch" ? "home" : current),
    onStart: start,
  });

  const canvas = { width: layout.width, height: layout.height, transform: `scale(${scale})` } as CSSProperties;
  // A resize keeps this left edge, as a real window keeps its top-left corner.
  const overlayPosition = { left: layout.overlayLeft, top: layout.overlayTop } as CSSProperties;
  // Once the first answer of a run is in, the comparison line glides across to show the window vanishing.
  const answered = view === "live" && demo.live.entries.some(entry => entry.done);
  const latestAnswer = view === "live" ? demo.live.entries.at(-1)?.id ?? null : null;
  const stageClass = ["dw-stage", layout.compact && "is-compact", view === "live" && "is-live", autoplay.pressing && "is-pressing"].filter(Boolean).join(" ");
  return <div ref={rootRef} className="dw">
    <h2 className="sr-only">Try the InterviewWin desktop app</h2>
    {/* Until measured, desktop-demo.css reserves the likely shape, so the page does not jump. */}
    <div ref={stageRef} className={stageClass} style={stageWidth ? { aspectRatio: `${layout.width} / ${layout.height}` } : undefined} onPointerDownCapture={takeOver}>
      {scale > 0 && <CompareSplit stops={layout.split} sweep={answered ? run : 0}>
        <div ref={canvasRef} className="dw-canvas" style={canvas}>
          <DemoCall playing={visibleShare >= VISIBLE} syncTo={view === "live" ? demo.clipSeconds : null} speaker={demo.speaker} />
          {/* Everything InterviewWin shows; left of the line (the interviewer's view) it is clipped away. */}
          <div className="dw-yours">
            {view === "home" && collapsed && <div className="dw-window dw-window-card iwd" data-mode="card">
              <DesktopBubble onOpen={() => setCollapsed(false)} />
            </div>}
            {view === "home" && !collapsed && <div className="dw-window dw-window-card iwd" data-mode="card">
              <main className="iwd-card dw-card">
                <DesktopHeader minutes={minutesLabel(DEMO_USER.minute_limit, DEMO_USER.minutes_used)} onMinimize={() => setCollapsed(true)}
                  onClose={() => setView("hidden")} onDashboard={() => router.push("/interview")} onBuyMinutes={buyMinutes} onSignOut={null} />
                <DesktopHome user={DEMO_USER} sessions={[]} notice={notice} onDismissNotice={() => setNotice("")} onCreate={start} onBuyMinutes={buyMinutes} onRefresh={noop} />
              </main>
            </div>}
            {view === "live" && <div key={run} className="dw-window dw-window-live iwd" data-mode="overlay" style={overlayPosition}>
              <DesktopLiveOverlay live={demo.live} user={DEMO_USER} setup={DEMO_SETUP} overlayWidth={overlayWidth} onOverlayWidth={setRequestedWidth}
                shortcutStatus={null} platform={platformName()} preview={{ ...layout.preview, scale }} />
            </div>}
            {view === "hidden" && <button type="button" className="dw-reopen" onClick={() => setView("home")}><AudioLines size={18} aria-hidden="true" />Open InterviewWin</button>}
            {autoplay.pointer && <DemoPointer target={autoplay.pointer} pressing={autoplay.pressing} />}
          </div>
          {view === "live" && <FrameBadges key={run} latestAnswer={latestAnswer} answered={answered} />}
        </div>
      </CompareSplit>}
    </div>
    <div className="dw-bar">
      <span>Sample session: no microphone, nothing recorded. Drag the line to see what the interviewer sees. It plays on its own; click anything to take over.</span>
      <span className="dw-bar-actions">
        {view === "live" && <button type="button" onClick={start}><RotateCcw size={14} aria-hidden="true" />Restart</button>}
        <Link href="/download">Get the desktop app <ArrowRight size={14} aria-hidden="true" /></Link>
      </span>
    </div>
  </div>;
}
