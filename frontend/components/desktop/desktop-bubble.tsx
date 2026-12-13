"use client";
import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { AudioLines } from "lucide-react";

type Props = {
  /** Click (or Enter): open the full window again. */
  onOpen: () => void;
  /** Move the window by a drag step. Absent where the page cannot move its window (a browser, an older app). */
  onMove?: (dx: number, dy: number) => void;
  /** While a session is live: a dot shows it is still listening. */
  listening?: boolean;
  /** Answers that arrived while minimized. */
  unread?: number;
};

/** A press that moves less than this is a click, not a drag. */
const DRAG_THRESHOLD = 4;

type Drag = { id: number; x: number; y: number; moved: boolean; dx: number; dy: number; frame: number };

/**
 * The minimized window: only the round logo. Click opens everything again; drag moves it. Where the page
 * cannot move the window itself, the thin ring around the logo is an OS drag area instead.
 */
export function DesktopBubble({ onOpen, onMove, listening = false, unread = 0 }: Props) {
  const drag = useRef<Drag | null>(null);
  const dragged = useRef(false);

  function flush(state: Drag) {
    state.frame = 0;
    const { dx, dy } = state;
    state.dx = 0; state.dy = 0;
    if (dx || dy) onMove?.(dx, dy);
  }
  function down(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!onMove || event.button !== 0) return;
    drag.current = { id: event.pointerId, x: event.screenX, y: event.screenY, moved: false, dx: 0, dy: 0, frame: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: ReactPointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    // Screen coordinates do not change when the window moves under the pointer, so each step is exact.
    const dx = event.screenX - state.x, dy = event.screenY - state.y;
    if (!state.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    state.moved = true;
    state.dx += dx; state.dy += dy; state.x = event.screenX; state.y = event.screenY;
    if (!state.frame) state.frame = requestAnimationFrame(() => flush(state));
  }
  function up(event: ReactPointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    drag.current = null;
    if (state.frame) cancelAnimationFrame(state.frame);
    flush(state);
    dragged.current = state.moved;
  }
  function click() {
    // The click that ends a drag does not open the window.
    if (dragged.current) { dragged.current = false; return; }
    onOpen();
  }

  const label = `Open InterviewWin${unread > 0 ? `, ${unread} new answer${unread === 1 ? "" : "s"}` : ""}`;
  return <div className={`iwd-bubble-wrap ${onMove ? "" : "is-os-drag"}`}>
    <button type="button" className="iwd-bubble" aria-label={label} title={onMove ? "Click to open · drag to move" : "Click to open · drag the edge to move"}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={click}>
      <AudioLines size={24} strokeWidth={2.2} aria-hidden="true" />
      {listening && <i className="iwd-bubble-live" aria-hidden="true" />}
      {unread > 0 && <b className="iwd-bubble-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</b>}
    </button>
  </div>;
}
