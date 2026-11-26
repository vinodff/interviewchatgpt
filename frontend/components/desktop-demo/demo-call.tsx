import Image from "next/image";
import { Mic, MicOff, MonitorUp, PhoneOff, Video } from "lucide-react";
import type { DemoSpeaker } from "@/lib/desktop-demo";

type Props = { speaker: DemoSpeaker | null };

/**
 * A generic video call behind the preview, so the desktop window floats over something familiar.
 * The stills are the ones the 3D interview scene uses, served unoptimized so both share one download.
 */
export function DemoCall({ speaker }: Props) {
  return <div className="dw-call" aria-hidden="true">
    <div className="dw-call-top">
      <span className="dw-call-rec" />
      <span>Interview · Acme · Software Engineer</span>
    </div>
    <div className="dw-call-tiles">
      <figure className={`dw-tile dw-tile-them ${speaker === "interviewer" ? "is-speaking" : ""}`}>
        <Image src="/scene/interviewer.webp" alt="" fill unoptimized />
        <figcaption><Mic size={13} />Sarah · Hiring manager</figcaption>
      </figure>
      <figure className={`dw-tile dw-tile-you ${speaker === "user" ? "is-speaking" : ""}`}>
        <Image src="/scene/candidate.webp" alt="" fill unoptimized />
        <figcaption>{speaker === "user" ? <Mic size={13} /> : <MicOff size={13} />}You</figcaption>
      </figure>
    </div>
    <div className="dw-call-controls">
      <span><Mic size={17} /></span>
      <span><Video size={17} /></span>
      <span><MonitorUp size={17} /></span>
      <span className="is-leave"><PhoneOff size={17} /></span>
    </div>
  </div>;
}
