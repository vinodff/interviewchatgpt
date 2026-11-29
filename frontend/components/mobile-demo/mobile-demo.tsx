"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, BatteryFull, RotateCcw, Signal, Wifi } from "lucide-react";
import { DemoCall } from "@/components/desktop-demo/demo-call";
import { useReducedMotion } from "@/components/desktop-demo/use-media";
import { COMPACT_BELOW_PX, useStageWidth, useVisibleShare, VISIBLE } from "@/components/desktop-demo/use-stage";
import { APP_VIEWPORT, MobileLiveScreen } from "./mobile-live-screen";
import { useMobileDemo } from "./use-mobile-demo";
import "@/components/desktop-demo/desktop-demo.css";
import "./mobile-demo.css";

/**
 * The home page preview in Mobile mode: the sample call plays on a laptop, and a phone slides in
 * beside it running the web app's mobile live screen, answering the interviewer's questions as
 * they are asked: a spoken answer, then code. Nothing is recorded and nothing is sent anywhere.
 */
type Layout = {
  width: number; height: number;
  /** The laptop: its lid's top-left corner and screen width (the lid adds a 12px bezel). */
  laptop: { left: number; top: number; screen: number };
  /** The phone: its top-left corner, the scale of the app's viewport, and how far left it slides in from. */
  phone: { left: number; top: number; scale: number; from: number };
  /** Answer text size (Answer options): larger where the whole preview is drawn small. */
  textSize: number;
};

/** The desktop preview's canvas, which the laptop screen shows scaled down: a 16:9 call between a top bar and controls. */
const CALL = { width: 1180, height: 768 } as const;
const STATUS_BAR = 30;
const PHONE_FRAME = 11;
/** Same design sizes as the desktop preview, so switching modes does not move the page. The laptop is centred on the phone. */
const WIDE: Layout = { width: 1180, height: 768, laptop: { left: 48, top: 149, screen: 696 }, phone: { left: 836, top: 83, scale: 0.75, from: -1180 }, textSize: 17 };
const NARROW: Layout = { width: 640, height: 860, laptop: { left: 26, top: 120, screen: 400 }, phone: { left: 270, top: 84, scale: 0.92, from: -720 }, textSize: 20 };
/** The phone's slide (mobile-demo.css: .2s delay, 1.5s), then a beat before the session starts. */
const START_AFTER_MS = 2000;
const START_AFTER_REDUCED_MS = 300;

export function MobileDemo() {
  const [stageRef, stageWidth] = useStageWidth();
  const [rootRef, visibleShare] = useVisibleShare();
  const reducedMotion = useReducedMotion();
  const layout = stageWidth && stageWidth < COMPACT_BELOW_PX ? NARROW : WIDE;
  const scale = stageWidth / layout.width;
  const demo = useMobileDemo({ paused: visibleShare < VISIBLE });
  const [locked, setLocked] = useState(false);
  /** The phone slides in the first time the preview is in view; the session starts once it has landed. */
  const [entered, setEntered] = useState(false);
  /** Set by the first start, on its own or from the phone's Start button, so the other does not restart it. */
  const started = useRef(false);
  const { begin } = demo;

  useEffect(() => {
    if (entered || visibleShare < VISIBLE) return;
    const timer = window.setTimeout(() => setEntered(true), 0);
    return () => window.clearTimeout(timer);
  }, [entered, visibleShare]);
  useEffect(() => {
    if (!entered) return;
    const timer = window.setTimeout(() => {
      if (started.current) return;
      started.current = true;
      begin();
    }, reducedMotion ? START_AFTER_REDUCED_MS : START_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [entered, reducedMotion, begin]);

  function lock(on: boolean) { setLocked(on); demo.setLocked(on); }
  function restart() { started.current = true; setLocked(false); begin(); }

  const live = demo.state.phase === "connecting" || demo.state.phase === "listening";
  const callScale = layout.laptop.screen / CALL.width;
  const deviceHeight = STATUS_BAR + APP_VIEWPORT.height;
  const canvas = { width: layout.width, height: layout.height, transform: `scale(${scale})` } as CSSProperties;
  const laptop = { left: layout.laptop.left, top: layout.laptop.top } as CSSProperties;
  const laptopScreen = { width: layout.laptop.screen, height: CALL.height * callScale } as CSSProperties;
  const phone = { left: layout.phone.left, top: layout.phone.top, padding: PHONE_FRAME, "--mw-from": `${layout.phone.from}px` } as CSSProperties;
  const phoneScreen = { width: APP_VIEWPORT.width * layout.phone.scale, height: deviceHeight * layout.phone.scale } as CSSProperties;
  const device = { height: deviceHeight, transform: `scale(${layout.phone.scale})` } as CSSProperties;
  return <div ref={rootRef} className="dw mw">
    <h2 className="sr-only">Try InterviewWin on your phone</h2>
    <div ref={stageRef} className={`dw-stage mw-stage ${layout === NARROW ? "is-narrow" : ""}`} style={stageWidth ? { aspectRatio: `${layout.width} / ${layout.height}` } : undefined}>
      {scale > 0 && <div className="dw-canvas" style={canvas}>
        <div className="mw-laptop" style={laptop} aria-hidden="true">
          <div className="mw-lid">
            <div className="mw-laptop-screen" style={laptopScreen}>
              <div className="mw-call" style={{ transform: `scale(${callScale})` }}>
                <DemoCall playing={visibleShare >= VISIBLE} syncTo={live ? demo.clipSeconds : null} speaker={demo.speaker} />
              </div>
            </div>
          </div>
          <div className="mw-base" />
        </div>
        {/* Out of the tab order until it has slid into view. */}
        <div className={`mw-phone ${entered ? "is-in" : ""}`} style={phone} inert={!entered}>
          <div className="mw-phone-screen" style={phoneScreen}>
            <div className="mw-device" style={device}>
              <div className="mw-statusbar" aria-hidden="true">
                <span>9:41</span><i className="mw-camera" />
                <span className="mw-status-icons"><Signal size={14} /><Wifi size={14} /><BatteryFull size={18} /></span>
              </div>
              <div className="mw-viewport">
                <MobileLiveScreen demo={demo.state} locked={locked} onLock={lock} onStart={restart} onEnd={demo.end} textSize={layout.textSize} />
              </div>
              <span className="mw-home-bar" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>}
    </div>
    <div className="dw-bar">
      <span>Sample session: no microphone, nothing recorded. InterviewWin runs in your phone&apos;s browser, right beside the call.</span>
      <span className="dw-bar-actions">
        {live && <button type="button" onClick={restart}><RotateCcw size={14} aria-hidden="true" />Restart</button>}
        <Link href="/interview?view=live">Try it on your phone <ArrowRight size={14} aria-hidden="true" /></Link>
      </span>
    </div>
  </div>;
}
