import { practiceTools, toolPath, type Tool } from "./practice";
// Meta (Facebook) Pixel helpers. Pixel ID can be overridden with NEXT_PUBLIC_META_PIXEL_ID.
export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() || "1153830447059052";

type Fbq = (...args: unknown[]) => void;

function fbq(): Fbq | null {
  if (typeof window === "undefined" || !META_PIXEL_ID) return null;
  const f = (window as unknown as { fbq?: Fbq }).fbq;
  return typeof f === "function" ? f : null;
}

function once(key: string): boolean {
  try {
    const k = `iw_px_${key}`;
    if (window.sessionStorage.getItem(k)) return false;
    window.sessionStorage.setItem(k, "1");
  } catch {
    /* storage unavailable: still track */
  }
  return true;
}

// Only a fixed label can accompany an existing conversion event. Never read form values or query strings.
const GUIDE_KEY = "iw_guide_click";
const guides = new Map<string, string>([
  ...practiceTools.map(tool => [toolPath(tool), tool.name] as const),
  ["/blog/mock-interview-questions", "Mock interview scorecard"],
  ["/blog/self-introduction-generator", "Introduction builder"],
  ["/practice", "Video practice"],
  ["/blog/how-to-disagree-in-a-group-discussion", "Discussion practice"],
  ["/blog/telugu-to-english-interview-practice", "Telugu practice"],
  ["/blog/cluely-vs-lockedin-ai", "Cluely comparison"],
  ["/blog/parakeet-ai-alternatives", "Parakeet comparison"],
  ["/blog/final-round-ai-alternatives", "Final Round comparison"],
]);

export function rememberGuideClick() {
  if (typeof window === "undefined" || !guides.has(window.location.pathname)) return;
  try {
    window.sessionStorage.setItem(GUIDE_KEY, JSON.stringify([window.location.pathname, Date.now()]));
  } catch {
    // Navigation also works in browsers with disabled storage.
  }
}

function guideAttribution() {
  if (typeof window === "undefined") return {};
  try {
    const [path, when] = JSON.parse(window.sessionStorage.getItem(GUIDE_KEY) ?? "[]");
    const category = guides.get(path);
    const age = Date.now() - when;
    return category && age >= 0 && age < 30 * 60 * 1000 ? { content_category: category } : {};
  } catch {
    return {};
  }
}

/** Fire once per new account (account created in the last 10 minutes). */
export function trackSignup(userId: string, createdAt?: string) {
  const f = fbq();
  if (!f || !createdAt) return;
  const ageMs = Date.now() - new Date(createdAt).getTime();
  if (!(ageMs >= 0 && ageMs < 10 * 60 * 1000)) return;
  if (!once(`signup_${userId}`)) return;
  f("track", "CompleteRegistration", { content_name: "InterviewWin signup", ...guideAttribution() });
}

/** Fire once per paid order. */
export function trackPurchase(orderId: string, valueInr: number, plan: string) {
  const f = fbq();
  if (!f || !once(`purchase_${orderId}`)) return;
  f("track", "Purchase", { value: valueInr, currency: "INR", content_name: plan, ...guideAttribution() }, { eventID: orderId });
}

/** Fire when checkout starts. */
export function trackInitiateCheckout(plan: string, valueInr?: number) {
  const f = fbq();
  if (!f) return;
  f("track", "InitiateCheckout", { content_name: plan, ...guideAttribution(), ...(valueInr ? { value: valueInr, currency: "INR" } : {}) });
}

/** Fixed event labels only. Raw drafts, questions and answers stay on the device. */
export function trackPractice(slug: Tool["slug"]) {
  const tool = practiceTools.find(item => item.slug === slug);
  if (!tool) return;
  try {
    const f = fbq();
    if (f && once("practice_" + slug)) {
      f("trackCustom", "PracticeCompleted", {content_name:tool.name, ...guideAttribution()});
    }
  } catch {
    // A blocked analytics script must never interrupt a practice session.
  }
}

/** First completed live session observed in this tab, not a lifetime account metric. */
export function trackLiveCompletion() {
  try {
    const f = fbq();
    if (f && once("live_completion")) f("trackCustom", "FirstLiveSessionInTab", guideAttribution());
  } catch {
    // Measurement must not affect capture cleanup or billing.
  }
}
