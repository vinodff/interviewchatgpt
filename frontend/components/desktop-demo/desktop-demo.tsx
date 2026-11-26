"use client";
import { useCallback, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, AudioLines, RotateCcw } from "lucide-react";
import { DesktopHeader } from "@/components/desktop/desktop-header";
import { DesktopHome } from "@/components/desktop/desktop-home";
import { DesktopLiveOverlay, OVERLAY_WIDTH, type OverlayPreview } from "@/components/desktop/desktop-live";
import { minutesLabel } from "@/components/desktop/desktop-ui";
import type { SessionStats } from "@/lib/desktop-answers";
import { demoEndNotice } from "@/lib/desktop-demo";
import { DEFAULT_SETUP, type DesktopSetup } from "@/lib/desktop-setup";
import type { User } from "@/lib/types";
import { DemoCall } from "./demo-call";
import { DemoPointer } from "./demo-pointer";
import { useAutoplay } from "./use-autoplay";
import { useDemoLive } from "./use-demo-live";
import "@/components/desktop/desktop.css";
import "./desktop-demo.css";

/**
 * The home page preview of the desktop app: the app's real window components, centred on a sample
 * call, playing a scripted session. It starts on its own once it is in view; any click hands control
 * to the visitor. Nothing is recorded and nothing is sent anywhere.
 */
type View = "launch" | "home" | "live" | "hidden";
type Layout = { width: number; height: number; compact: boolean; overlayWidth: number; overlayTop: number; preview: OverlayPreview };

/** Design sizes, scaled to fit the page. The answer card starts slightly see-through (its Opacity setting). */
const WIDE: Layout = { width: 1180, height: 780, compact: false, overlayWidth: OVERLAY_WIDTH.initial, overlayTop: 24, preview: { transcriptOpen: true, bodyHeight: 230, textScale: 100, opacity: 85 } };
const COMPACT: Layout = { width: 640, height: 860, compact: true, overlayWidth: 616, overlayTop: 12, preview: { transcriptOpen: true, bodyHeight: 250, textScale: 130, opacity: 88 } };
const COMPACT_BELOW_PX = 720;
const EDGE = 12;
/** Share of the preview on screen: below VISIBLE the script pauses; from ENGAGED it may start on its own. */
const VISIBLE = 0.15;
const ENGAGED = 0.4;

const DEMO_USER: User = { id: "demo", email: "", name: "You", plan: "pro", github_username: "", profile: {}, minutes_used: 18, minute_limit: 60 };
const DEMO_SETUP: DesktopSetup = { ...DEFAULT_SETUP, company: "Acme", role: "Software Engineer" };
const noop = () => undefined;

function platformName(): string {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent) ? "darwin" : "win32";
}

type RefCallback = (element: HTMLDivElement | null) => void;

/** The width the stage has, from the moment it is laid out. */
function useStageWidth(): [RefCallback, number] {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((element: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!element) return;
    observer.current = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.current.observe(element);
  }, []);
  return [ref, width];
}

/** How much of the preview is on screen, from 0 to 1. */
function useVisibleShare(): [RefCallback, number] {
  const [share, setShare] = useState(0);
  const observer = useRef<IntersectionObserver | null>(null);
  const ref = useCallback((element: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!element) return;
    observer.current = new IntersectionObserver(([entry]) => setShare(entry.intersectionRatio), { threshold: [0, VISIBLE, ENGAGED] });
    observer.current.observe(element);
  }, []);
  return [ref, share];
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
  const overlayWidth = Math.min(requestedWidth ?? layout.overlayWidth, layout.width - EDGE * 2);

  const onEnded = useCallback((stats: SessionStats) => {
    setView("home"); setCollapsed(false);
    setNotice(demoEndNotice(stats));
  }, []);
  const demo = useDemoLive({ paused: visibleShare < VISIBLE, onEnded });

  /** Also restarts a running session: the script begins again from the top. */
  function start() { setNotice(""); setRequestedWidth(null); setRun(value => value + 1); setView("live"); demo.begin(); }
  function buyMinutes() { document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth", block: "start" }); }
  function takeOver() {
    if (takenOver) return;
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
  // Centred on the call. A resize keeps this left edge, as a real window keeps its top-left corner.
  const overlayPosition = { left: (layout.width - layout.overlayWidth) / 2, top: layout.overlayTop } as CSSProperties;
  const stageClass = ["dw-stage", layout.compact && "is-compact", view === "live" && "is-live", autoplay.pressing && "is-pressing"].filter(Boolean).join(" ");
  return <div ref={rootRef} className="dw" id="product-preview">
    <h2 className="sr-only">Try the InterviewWin desktop app</h2>
    {/* Until measured, desktop-demo.css reserves the likely shape, so the page does not jump. */}
    <div ref={stageRef} className={stageClass} style={stageWidth ? { aspectRatio: `${layout.width} / ${layout.height}` } : undefined} onPointerDownCapture={takeOver}>
      {scale > 0 && <div ref={canvasRef} className="dw-canvas" style={canvas}>
        <DemoCall speaker={view === "live" ? demo.speaker : null} />
        {view === "home" && <div className="dw-window dw-window-card iwd" data-mode="card">
          <main className="iwd-card dw-card">
            <DesktopHeader minutes={minutesLabel(DEMO_USER.minute_limit, DEMO_USER.minutes_used)} collapsed={collapsed} onCollapse={() => setCollapsed(value => !value)}
              onClose={() => setView("hidden")} onDashboard={() => router.push("/interview")} onBuyMinutes={buyMinutes} onSignOut={null} />
            {!collapsed && <DesktopHome user={DEMO_USER} sessions={[]} notice={notice} onDismissNotice={() => setNotice("")} onCreate={start} onBuyMinutes={buyMinutes} onRefresh={noop} />}
          </main>
        </div>}
        {view === "live" && <div key={run} className="dw-window dw-window-live iwd" data-mode="overlay" style={overlayPosition}>
          <DesktopLiveOverlay live={demo.live} user={DEMO_USER} setup={DEMO_SETUP} overlayWidth={overlayWidth} onOverlayWidth={setRequestedWidth}
            shortcutStatus={null} platform={platformName()} preview={{ ...layout.preview, scale }} />
        </div>}
        {view === "hidden" && <button type="button" className="dw-reopen" onClick={() => setView("home")}><AudioLines size={18} aria-hidden="true" />Open InterviewWin</button>}
        {autoplay.pointer && <DemoPointer target={autoplay.pointer} pressing={autoplay.pressing} />}
      </div>}
    </div>
    <div className="dw-bar">
      <span>Sample session: no microphone, nothing recorded. It plays on its own; click anything to take over.</span>
      <span className="dw-bar-actions">
        {view === "live" && <button type="button" onClick={start}><RotateCcw size={14} aria-hidden="true" />Restart</button>}
        <Link href="/download">Get the desktop app <ArrowRight size={14} aria-hidden="true" /></Link>
      </span>
    </div>
  </div>;
}
