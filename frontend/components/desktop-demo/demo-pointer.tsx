import type { CSSProperties } from "react";
import type { PointerTarget } from "./use-autoplay";

/** How far below-right of its target the pointer starts its glide, in canvas pixels. */
const FROM = { x: 220, y: 170 };

/** A mouse pointer that glides to a target and clicks it (the animation lives in desktop-demo.css). */
export function DemoPointer({ target, pressing }: { target: PointerTarget; pressing: boolean }) {
  const style = {
    "--to-x": `${target.x}px`, "--to-y": `${target.y}px`,
    "--from-x": `${target.x + FROM.x}px`, "--from-y": `${target.y + FROM.y}px`,
  } as CSSProperties;
  return <span className={`dw-pointer ${pressing ? "is-pressing" : ""}`} style={style} aria-hidden="true">
    <i className="dw-pointer-ripple" />
    <svg viewBox="0 0 24 24" width="28" height="28">
      <path d="M5 3v17l4.5-4.2 3.1 6.6 2.8-1.3-3-6.5h6.3z" fill="#fff" stroke="#0d1412" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  </span>;
}
