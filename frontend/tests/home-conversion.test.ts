import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FREE_MONTHLY_MINUTES, SIGNUP_HREF, TOUR_FEATURES } from "@/lib/feature-tour";
import { offerDue, OFFER_AFTER_DEMO_MS, OFFER_DELAY_MS, OFFER_KEY, OFFER_REST_MS, recordOfferShown } from "@/lib/offer-popup";
import { hasSession } from "@/lib/visitor-session";
import { DEMO_VIDEO } from "@/lib/demo-video";
import { MobileCtaBar } from "@/components/offer/mobile-cta-bar";
import { HomeHeroIntro } from "@/components/home-hero-intro";
import { PLAN_LIMITS } from "@/lib/supabase-server";
import { HomeFeatureTour } from "@/components/home-feature-tour/home-feature-tour";
import { HomeOfferBand } from "@/components/offer/home-offer-band";
import { OfferPopup } from "@/components/offer/offer-popup";

const memory = (initial: Record<string, string> = {}) => {
  const items = new Map(Object.entries(initial));
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) };
};

describe("the free offer", () => {
  it("promises the free minutes the free plan really grants", () => {
    expect(FREE_MONTHLY_MINUTES).toBe(PLAN_LIMITS.free);
    expect(SIGNUP_HREF).toBe("/interview?signup=1");
  });

  it("shows the popup once, then rests for a week", () => {
    const now = 1_800_000_000_000;
    const storage = memory();
    expect(offerDue(storage, now)).toBe(true);
    recordOfferShown(storage, now);
    expect(JSON.parse(storage.getItem(OFFER_KEY)!).shownAt).toBe(now);
    expect(offerDue(storage, now + 60_000)).toBe(false);
    expect(offerDue(storage, now + OFFER_REST_MS)).toBe(true);
  });

  it("copes with odd or missing storage", () => {
    const now = 1_800_000_000_000;
    expect(offerDue(null, now)).toBe(true);
    expect(offerDue(memory({ [OFFER_KEY]: "not json" }), now)).toBe(true);
    expect(offerDue(memory({ [OFFER_KEY]: JSON.stringify({ shownAt: now + 999_999 }) }), now)).toBe(true);
    expect(() => recordOfferShown({ setItem: () => { throw new Error("full"); } }, now)).not.toThrow();
  });

  it("the popup waits for its moment instead of opening with the page", () => {
    expect(renderToStaticMarkup(createElement(OfferPopup))).toBe("");
  });

  it("the band names both offers and leads to a free sign-up", () => {
    const markup = renderToStaticMarkup(createElement(HomeOfferBand));
    expect(markup).toContain("2 free live minutes every month");
    expect(markup).toContain("Spin to win up to 100 free minutes");
    expect(markup).toContain('href="/interview?signup=1"');
  });
});

describe("the feature tour", () => {
  it("has a clip and a poster for every feature", () => {
    for (const feature of TOUR_FEATURES) {
      for (const ext of ["mp4", "webp"]) {
        const file = join(process.cwd(), "public", "features", `${feature.id}.${ext}`);
        expect(existsSync(file), file).toBe(true);
        // Kept small, so the page stays quick on a phone.
        expect(statSync(file).size).toBeLessThan(ext === "mp4" ? 800_000 : 80_000);
      }
    }
  });

  it("covers the new features too", () => {
    expect(TOUR_FEATURES.map(feature => feature.id)).toEqual(expect.arrayContaining(["live", "coding", "mcq", "undetectable", "meeting", "bubble"]));
  });

  it("downloads nothing with the page: clips and posters wait until the tour is near", () => {
    const markup = renderToStaticMarkup(createElement(HomeFeatureTour));
    expect(markup.match(/<li /g)).toHaveLength(TOUR_FEATURES.length);
    expect(markup).not.toContain('preload="auto"');
    expect(markup).not.toContain("poster=");
    expect(markup).toContain('src="/features/live.mp4"');
  });
});

describe("weak spots on the way to sign-up", () => {
  const keys = (names: string[]) => ({ length: names.length, key: (index: number) => names[index] ?? null });

  it("knows a signed-in visitor by their saved session", () => {
    expect(hasSession(null)).toBe(false);
    expect(hasSession(keys(["iw.offer.v1", "theme"]))).toBe(false);
    expect(hasSession(keys(["sb-vcpvpzxytleafevindjb-auth-token"]))).toBe(true);
  });

  it("the popup waits for the demo video to finish instead of covering it", () => {
    const [minutes, seconds] = DEMO_VIDEO.duration.split(":").map(Number);
    expect(OFFER_AFTER_DEMO_MS).toBeGreaterThan((minutes * 60 + seconds) * 1000);
    expect(OFFER_AFTER_DEMO_MS).toBeGreaterThan(OFFER_DELAY_MS);
  });

  it("the phone bar stays hidden and out of reach until the visitor scrolls past the hero", () => {
    const markup = renderToStaticMarkup(createElement(MobileCtaBar));
    expect(markup).toContain('class="mcb"');
    expect(markup).toContain("inert");
    expect(markup).toContain('href="/interview?signup=1"');
  });

  it("the hero says it is free, and offers phones the demo instead of a desktop download", () => {
    const markup = renderToStaticMarkup(createElement(HomeHeroIntro, { platform: null }));
    expect(markup).toContain("Try it free");
    expect(markup).toContain(`${FREE_MONTHLY_MINUTES} free live minutes every month`);
    expect(markup).toContain("No card needed");
    expect(markup).toContain(`Watch the ${DEMO_VIDEO.duration} demo`);
    expect(markup).toMatch(/class="hhi-secondary hhi-pointer-only"[^>]*href="\/download"|href="\/download"[^>]*class="hhi-secondary hhi-pointer-only"/);
  });
});
