import type { CSSProperties } from "react";
import { Check, Mic, Play } from "lucide-react";
import { backdropColumns, DEMO_REELS, type BackdropCard } from "@/lib/demo-reels";
import { DEMO_ANSWERS } from "@/lib/desktop-demo-script";
import { REVIEWS } from "@/lib/reviews";
import { ReviewCard } from "./review-card";

/**
 * Soft, blurred layers drifting behind the gallery, so it feels full and deep: interview questions
 * InterviewWin answers (as the interviewer asked them), stills of the clips, and any real reviews.
 * A far layer of stills drifts the other way. Decoration only, so hidden from assistive tech.
 */
const SLUGS = DEMO_REELS.map(reel => reel.slug);
const NEAR = backdropColumns(DEMO_ANSWERS.map(answer => answer.question), REVIEWS, 6, SLUGS);
const FAR = backdropColumns([], [], 7, [...SLUGS, ...SLUGS.slice().reverse(), ...SLUGS]);

function Card({ card }: { card: BackdropCard }) {
  if (card.kind === "review") return <div className="dr-bubble dr-bubble-review"><ReviewCard review={card.review} /></div>;
  if (card.kind === "clip") return <div className="dr-still" style={{ backgroundImage: `url(/reels/${card.slug}.webp)` }}><Play size={16} /></div>;
  return <div className="dr-bubble">
    <span className="dr-bubble-who"><Mic size={12} />Interviewer</span>
    <p>{card.text}</p>
    <span className="dr-bubble-ready"><Check size={12} />Answer ready</span>
  </div>;
}

function Layer({ columns, far }: { columns: BackdropCard[][]; far?: boolean }) {
  return <div className={`dr-backdrop ${far ? "is-far" : ""}`} aria-hidden="true">
    {columns.map((cards, index) => <div key={index} className={`dr-backdrop-column ${(index + (far ? 1 : 0)) % 2 ? "is-down" : ""}`}
      style={{ "--drift": `${(far ? 70 : 46) + index * 7}s` } as CSSProperties}>
      {/* Two copies, so the drift loops without a seam. */}
      <div className="dr-backdrop-track">
        {[0, 1].map(copy => <div key={copy} className="dr-backdrop-set">{cards.map((card, cardIndex) => <Card key={cardIndex} card={card} />)}</div>)}
      </div>
    </div>)}
  </div>;
}

export function ReelsBackdrop() {
  return <>
    <Layer columns={FAR} far />
    <Layer columns={NEAR} />
  </>;
}
