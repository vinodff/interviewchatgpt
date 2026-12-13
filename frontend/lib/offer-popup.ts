/** When the free sign-up offer appears, and how long it rests after it has been seen. */
export const OFFER_KEY = "iw.offer.v1";
export const OFFER_DELAY_MS = 15_000;
/** Once the demo video starts, the timer waits until it is over (1:41) rather than covering it. */
export const OFFER_AFTER_DEMO_MS = 110_000;
/** Share of the page scrolled that also brings it up. */
export const OFFER_SCROLL_SHARE = .5;
export const OFFER_REST_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether the offer may show now: not seen in the last week. Without storage it may show, once per page. */
export function offerDue(storage: Pick<Storage, "getItem"> | null, now: number) {
  if (!storage) return true;
  try {
    const shownAt = Number(JSON.parse(storage.getItem(OFFER_KEY) || "{}").shownAt);
    return !Number.isFinite(shownAt) || shownAt > now || now - shownAt >= OFFER_REST_MS;
  } catch { return true; }
}

export function recordOfferShown(storage: Pick<Storage, "setItem"> | null, now: number) {
  try { storage?.setItem(OFFER_KEY, JSON.stringify({ shownAt: now })); } catch { /* a private window may refuse storage */ }
}
