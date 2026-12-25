import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ArrowRight, AudioLines, FileText, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { ProductPreview } from "@/components/product-preview";
import { DemoReels } from "@/components/demo-reels/demo-reels";
import { HomeHeroIntro } from "@/components/home-hero-intro";
import { HomeCompanies, HomePlatforms } from "@/components/home-proof/home-proof";
import { HomeFeatureTour } from "@/components/home-feature-tour/home-feature-tour";
import { HomeOfferBand } from "@/components/offer/home-offer-band";
import { MobileCtaBar } from "@/components/offer/mobile-cta-bar";
import { ScrollMotion } from "@/components/scroll-motion";
import { isBrowserWorkspace } from "@/lib/workspace-mode";
import { desktopPlatformFrom } from "@/lib/desktop-download";
import { PricingSection } from "@/components/pricing-section";
import { legacyInterviewUrl } from "@/lib/interview-navigation";
import { JsonLd } from "@/components/json-ld";
import { SessionDirectory } from "@/components/session-guides";
import { homeFaq } from "@/lib/home-faq";
import { FREE_MONTHLY_MINUTES, SIGNUP_HREF } from "@/lib/feature-tour";
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, faqJsonLd, organizationJsonLd, pageMetadata, softwareJsonLd, videoJsonLd, websiteJsonLd } from "@/lib/seo";
import "./home.css";

export const metadata = pageMetadata({ title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, path: "/", absoluteTitle: true });

const steps = [
  { icon: FileText, title: "Bring your experience.", text: "Add your resume and project notes so suggestions have something real to draw from." },
  { icon: SlidersHorizontal, title: "Make it feel like you.", text: "Choose your target role, answer style, and the way you like to read." },
  { icon: AudioLines, title: "Start the conversation.", text: "Confirm everyone’s permission, select your microphone, and start live assistance." },
];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  if (typeof query.reset === "string" && query.reset || typeof query.billing === "string") redirect(legacyInterviewUrl(query));
  const browser = isBrowserWorkspace();
  const requestHeaders = await headers();
  const platform = desktopPlatformFrom(requestHeaders.get("user-agent"), requestHeaders.get("sec-ch-ua-platform"));
  const faq = homeFaq(browser);
  return <ScrollMotion><div className="home-page">
    <JsonLd data={[organizationJsonLd(), websiteJsonLd(), softwareJsonLd(), videoJsonLd(), faqJsonLd(faq)]} />
    <section className="home-hero landing-container" data-scroll-scene>
      <HomeHeroIntro platform={platform} />
      <div className="home-product-scroll" data-scroll-layer="hero"><div className="home-product-stage" data-reveal data-reveal-delay="100"><ProductPreview /></div></div>
    </section>
    <div className="landing-container practice-entry">
      <div><h2>Try a free practice tool</h2><p>Check a resume, practise a mock interview or <Link href="/practice" prefetch={false}><u>watch a short answer and try it aloud</u></Link>. No sign-up needed.</p></div>
      <Link className="button button-primary" href="/tools">Explore free tools <ArrowRight size={17} /></Link>
    </div>
    <SessionDirectory />
    <DemoReels />
    <HomeFeatureTour />
    <HomeOfferBand />
    <HomePlatforms />
    <HomeCompanies />
    <section className="home-process" id="how-it-works"><div className="landing-container"><div className="home-process-heading" data-reveal><div><p className="home-kicker">A SIMPLE START</p><h2>Your next conversation,<br /><em>three steps away.</em></h2></div><Link href="/how-it-works" className="home-light-link">See the full walkthrough <ArrowRight size={17} /></Link></div><div className="home-steps">{steps.map(({ icon: Icon, title, text }, index) => <article key={title} data-reveal data-reveal-delay={index * 70}><div><Icon size={24} strokeWidth={1.6} /><span>0{index + 1}</span></div><h3>{title}</h3><p>{text}</p></article>)}</div><div className="home-consent"><ShieldCheck size={21} /><p><strong>You stay in control.</strong> Start and stop capture yourself. Use assistance only where everyone has agreed and the organizer’s rules allow it.</p></div></div></section>
    <PricingSection />
    <section id="questions" className="landing-section landing-container landing-faq"><div className="landing-section-heading"><p className="home-kicker">GOOD QUESTIONS.</p><h2>A few things<br /><em>before you begin.</em></h2><p>More answers in our <Link href="/help">help center <ArrowRight size={14} /></Link></p></div><div>
      {faq.map(({ question, answer, link }) => <details key={question}><summary>{question}</summary><p>{answer}{link && <> <Link href={link.href}>{link.label}</Link>.</>}</p></details>)}
    </div></section>
    <section className="home-final"><div className="landing-container" data-reveal><span className="home-final-icon"><AudioLines size={30} /></span><p className="home-kicker">BRING YOUR EXPERIENCE. FIND YOUR FLOW.</p><h2>Your story deserves<br /><em>a clear delivery.</em></h2><p>Take your first step toward a more focused conversation.</p><Link href={SIGNUP_HREF} className="button button-primary">Sign up free <ArrowRight size={18} /></Link><small>Start with {FREE_MONTHLY_MINUTES} free live minutes every month. No card needed.</small></div></section>
  </div><MobileCtaBar /></ScrollMotion>;
}


