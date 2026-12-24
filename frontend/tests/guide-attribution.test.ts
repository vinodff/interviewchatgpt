import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberGuideClick, trackInitiateCheckout, trackPurchase, trackSignup } from "@/lib/meta-pixel";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

function browser(pathname: string) {
  const store = new Map<string, string>();
  const fbq = vi.fn();
  const sessionStorage = { getItem: (key: string) => store.get(key), setItem: (key: string, value: string) => store.set(key, value) };
  vi.stubGlobal("window", { location: { pathname, search: "?draft=secret" }, fbq, sessionStorage });
  return { store, fbq, sessionStorage };
}

describe("guide conversion attribution", () => {
  it("adds only a fixed guide label to existing signup, checkout and paid order events", () => {
    const { fbq, store } = browser("/blog/self-introduction-generator");
    rememberGuideClick();
    expect(fbq).not.toHaveBeenCalled();
    expect(Array.from(store.values()).join("")).not.toContain("secret");
    trackSignup("example", new Date().toISOString());
    trackInitiateCheckout("starter", 199);
    trackPurchase("ord1", 199, "starter");
    trackPurchase("ord1", 199, "starter");
    expect(fbq.mock.calls.map(call => call[1])).toEqual(["CompleteRegistration", "InitiateCheckout", "Purchase"]);
    for (const call of fbq.mock.calls) expect(call[2].content_category).toBe("Introduction builder");
    expect(JSON.stringify(fbq.mock.calls)).not.toContain("secret");
  });
  it("drops expired attribution and rejects arbitrary stored content", () => {
    vi.useFakeTimers();
    const { fbq, store } = browser("/blog/parakeet-ai-alternatives");
    rememberGuideClick();
    trackInitiateCheckout("starter");
    expect(fbq.mock.calls[0][2].content_category).toBe("Parakeet comparison");
    vi.advanceTimersByTime(1800000);
    trackInitiateCheckout("starter");
    store.set("iw_guide_click", JSON.stringify(["arbitrary",Date.now()]));
    trackInitiateCheckout("starter");
    for (const call of fbq.mock.calls.slice(1)) expect(call[2]).toEqual({ content_name: "starter" });
  });
  it("keeps working when session storage is unavailable", () => {
    const { fbq, sessionStorage } = browser("/blog/cluely-vs-lockedin-ai");
    Object.assign(sessionStorage, { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } });
    rememberGuideClick();
    trackInitiateCheckout("starter");
    expect(fbq.mock.calls[0][2]).toEqual({ content_name: "starter" });
  });
});
