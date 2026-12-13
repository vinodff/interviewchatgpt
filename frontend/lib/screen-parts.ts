/**
 * A long question captured in parts: the user adds the screen (Ctrl+Alt+S), scrolls, adds it again, and
 * Analyze answers from every part at once. Shared by the desktop page and the analyze route.
 */
export type ScreenShot = { image: string; mime: "image/jpeg" | "image/png" };
export type ScreenPart = ScreenShot & { at: number };

/** The most parts one question may have. */
export const MAX_SCREEN_PARTS = 8;
/** All parts of one request together, in base64 characters: hosting refuses requests over 4.5 MB. With 8
 * parts each gets about 450 KB, which keeps a 1600-pixel-wide screenshot of text sharp (JPEG quality 0.7). */
export const MAX_SCREEN_PARTS_BASE64 = 3_600_000;
/** Parts added longer ago than this belong to an earlier question and are left out. */
export const SCREEN_PART_TTL_MS = 5 * 60_000;

export function freshParts<T extends { at: number }>(parts: readonly T[], now: number): T[] {
  return parts.filter(part => now - part.at <= SCREEN_PART_TTL_MS && part.at <= now);
}

/**
 * The parts after adding a capture: stale parts are dropped, a capture identical to the last part (the
 * screen did not move) is not added twice, and there are never more than MAX_SCREEN_PARTS.
 */
export function addScreenPart(parts: readonly ScreenPart[], capture: ScreenShot, now: number): { parts: ScreenPart[]; added: boolean } {
  const fresh = freshParts(parts, now);
  if (fresh.length >= MAX_SCREEN_PARTS || fresh.at(-1)?.image === capture.image) return { parts: fresh, added: false };
  return { parts: [...fresh, { image: capture.image, mime: capture.mime, at: now }], added: true };
}

/** Re-encode one part to at most maxBase64 characters, or null when it cannot be made that small. */
export type ShrinkPart = (part: ScreenShot, maxBase64: number) => Promise<ScreenShot | null>;

/**
 * Fit several parts into one request: each part larger than its equal share of the budget is re-encoded
 * smaller. One part goes as captured (the single-screen limit applies). Null when they cannot fit.
 */
export async function fitScreenParts(parts: readonly ScreenShot[], shrink: ShrinkPart = shrinkInPage): Promise<ScreenShot[] | null> {
  if (parts.length <= 1) return parts.map(part => ({ image: part.image, mime: part.mime }));
  const share = Math.floor(MAX_SCREEN_PARTS_BASE64 / parts.length);
  const fitted: ScreenShot[] = [];
  for (const part of parts) {
    if (part.image.length <= share) { fitted.push({ image: part.image, mime: part.mime }); continue; }
    const smaller = await shrink(part, share).catch(() => null);
    if (!smaller || smaller.image.length > share) return null;
    fitted.push(smaller);
  }
  return fitted;
}

/** Lower JPEG quality first (keeps text sharp), then narrower sizes. */
const SHRINK_STEPS: ReadonlyArray<readonly [scale: number, quality: number]> = [[1, 0.7], [1, 0.55], [0.85, 0.6], [0.7, 0.6], [0.55, 0.6]];

/** Re-encode a screenshot as a smaller JPEG in the page, with a canvas. */
export async function shrinkInPage(part: ScreenShot, maxBase64: number): Promise<ScreenShot | null> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") return null;
  const bytes = Uint8Array.from(atob(part.image), character => character.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: part.mime }));
  try {
    for (const [scale, quality] of SHRINK_STEPS) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", quality);
      const image = url.slice(url.indexOf(",") + 1);
      if (image.length <= maxBase64) return { image, mime: "image/jpeg" };
    }
    return null;
  } finally { bitmap.close(); }
}
