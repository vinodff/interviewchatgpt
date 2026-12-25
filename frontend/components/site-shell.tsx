import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, AudioLines } from "lucide-react";
import { Brand } from "./brand";
import { SiteHeader } from "./site-header";
import { sessionGuides, sessionSlugs } from "@/lib/session-guides";
import { PrizeOfferBar } from "./referral/prize-offer";
import { SiteMotion } from "./site-motion";
import { OfferPopup } from "./offer/offer-popup";
import { businessAddress, supportEmail, supportPhone } from "@/lib/site-content";

const footerGroups = [
  { title: "Product", links: [["Features", "/features"], ["How it works", "/how-it-works"], ["Pricing", "/plans"], ["Desktop app", "/download"], ["Start live interview", "/interview?view=live"]] },
  { title: "Resources", links: [["Blog", "/blog"], ["Free practice tools", "/tools"], ["Mock interview kit", "/blog/mock-interview-questions"], ["Introduction builder", "/blog/self-introduction-generator"], ["GD topics and answers", "/blog/group-discussion-topics"], ["Compare assistants", "/blog/cluely-vs-lockedin-ai"], ["About", "/about"], ["Help center", "/help"], ["Contact Us", "/contact"]] },
  { title: "Session guides", links: sessionSlugs.map(slug => [sessionGuides[slug].label, `/${slug}`]) },
  { title: "The essentials", links: [["Privacy Policy", "/privacy"], ["Terms & Conditions", "/terms"], ["Refunds & Cancellations", "/refund-policy"], ["Shipping & Delivery", "/shipping-policy"]] },
];

export function SiteShell({ children }: { children: ReactNode }) {
  return <div className="landing site-shell"><a className="skip-link" href="#landing-main">Skip to content</a><SiteMotion /><PrizeOfferBar /><SiteHeader /><main id="landing-main" tabIndex={-1}>{children}</main><OfferPopup />
    <footer className="site-footer"><div className="landing-container"><div className="site-footer-grid"><div className="site-footer-brand"><Link href="/" className="landing-brand"><Brand /><span className="sr-only"> Home</span></Link><p>Your experience is the source.<br />Your voice makes the difference.</p><div className="site-footer-contact"><a href={`mailto:${supportEmail}`}>{supportEmail}</a><a href={`tel:${supportPhone.replace(/\s+/g, "")}`}>{supportPhone}</a><span className="site-footer-address">{businessAddress}</span></div></div>{footerGroups.map(group => <nav aria-label={group.title} key={group.title}><h2>{group.title}</h2>{group.links.map(([label, href]) => <Link prefetch={false} href={href} key={href}>{label}</Link>)}</nav>)}</div><div className="site-footer-bottom"><span>© {new Date().getFullYear()} InterviewWin Live</span><span><AudioLines size={14} aria-hidden="true" /> Assistance with permission. Always.</span></div></div></footer>
  </div>;
}

export function SiteCta() {
  return <section className="landing-final"><div className="landing-container" data-reveal><p className="eyebrow">BRING WHAT YOU KNOW</p><h2>Make room for a<br /><em>better conversation.</em></h2><Link href="/interview?view=live" className="button button-primary">Start live interview <ArrowRight size={18} aria-hidden="true" /></Link><p>Start with your experience. Keep your own voice.</p></div></section>;
}
