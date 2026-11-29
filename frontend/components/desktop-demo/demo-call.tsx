"use client";
import { memo, useEffect, useRef, useState } from "react";
import { Mic, MicOff, MonitorUp, PhoneOff, Video } from "lucide-react";
import { clipDrift, clipSpeaker, type DemoSpeaker } from "@/lib/desktop-demo";
import { DEMO_CLIP } from "@/lib/desktop-demo-script";
import { usePageVisible, useReducedMotion } from "./use-media";

/** The interviewer full frame, the candidate's self-view baked into its top-left corner. Silent, 720p. */
const CLIP_SRC = "/scene/interview-call.mp4";
const CLIP_POSTER = "/scene/interview-call.webp";
/** Further than this from where the script is (seconds), the clip jumps back in step. */
const MAX_DRIFT_S = 0.3;

type Props = {
  /** False while the preview is off screen: the clip waits there, like the script. */
  playing: boolean;
  /** While a session runs, where the clip should be (seconds), so whoever talks matches the transcript. */
  syncTo: (() => number) | null;
  /** While a session runs, who the transcript says is talking. The rings follow it, even if the clip cannot play. */
  speaker: DemoSpeaker | null;
};

/**
 * A generic video call behind the preview, so the desktop window floats over something familiar.
 * It plays the same short clip on a loop; the scripted session is timed to it. Memoized: its props
 * barely change, while the previews around it re-render for every streamed word.
 */
export const DemoCall = memo(function DemoCall({ playing, syncTo, speaker: scriptSpeaker }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  /** Who is talking at the clip's current position. */
  const [clipTalker, setClipTalker] = useState<DemoSpeaker | null>(null);
  const reducedMotion = useReducedMotion();
  const pageVisible = usePageVisible();
  const shouldPlay = playing && pageVisible && !reducedMotion;
  const speaker = syncTo ? scriptSpeaker : shouldPlay ? clipTalker : null;

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (!shouldPlay) { element.pause(); return; }
    // Autoplay needs the muted property itself, which React does not always set before playing.
    element.muted = true;
    element.play().catch(() => {
      // Refused (e.g. battery saver) or interrupted by a pause: the still frame stays, which is fine.
    });
  }, [shouldPlay]);

  function onTimeUpdate() {
    const element = video.current;
    if (!element) return;
    const target = syncTo?.();
    const length = element.duration || DEMO_CLIP.loopMs / 1000;
    if (target !== undefined && !element.paused && !element.seeking && Math.abs(clipDrift(element.currentTime, target, length)) > MAX_DRIFT_S) {
      element.currentTime = target;
    }
    setClipTalker(clipSpeaker(element.currentTime));
  }

  return <div className="dw-call" aria-hidden="true">
    <div className="dw-call-top">
      <span className="dw-call-rec" />
      <span className="dw-call-title">Interview · Acme · Software Engineer</span>
    </div>
    <div className={`dw-call-stage ${speaker === "interviewer" ? "is-speaking" : ""}`}>
      {/* Only the poster and metadata load until the preview is on screen and the clip plays. */}
      <video ref={video} className="dw-call-video" src={CLIP_SRC} poster={CLIP_POSTER} muted loop playsInline preload="metadata" disablePictureInPicture tabIndex={-1} onTimeUpdate={onTimeUpdate} />
      <span className={`dw-self ${speaker === "user" ? "is-speaking" : ""}`}>
        <span className="dw-name">{speaker === "user" ? <Mic size={13} /> : <MicOff size={13} />}You</span>
      </span>
      <span className="dw-name dw-name-them"><Mic size={13} />Sarah · Hiring manager</span>
    </div>
    <div className="dw-call-controls">
      <span><Mic size={17} /></span>
      <span><Video size={17} /></span>
      <span><MonitorUp size={17} /></span>
      <span className="is-leave"><PhoneOff size={17} /></span>
    </div>
  </div>;
});
