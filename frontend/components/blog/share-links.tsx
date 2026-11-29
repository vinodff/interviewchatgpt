import { Linkedin, Link2, MessageCircle, Twitter } from "lucide-react";

/** Plain share links (no third-party scripts), so a post can travel on WhatsApp, LinkedIn and X. */
export function shareTargets(url: string, title: string) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  return [
    { label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`, icon: MessageCircle },
    { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`, icon: Linkedin },
    { label: "X", href: `https://twitter.com/intent/tweet?url=${u}&text=${t}`, icon: Twitter },
  ];
}

export function ShareLinks({ url, title }: { url: string; title: string }) {
  return <div className="blog-share">
    <p><Link2 size={15} aria-hidden="true" /> Share this guide</p>
    <ul>{shareTargets(url, title).map(({ label, href, icon: Icon }) => <li key={label}><a href={href} target="_blank" rel="noopener noreferrer"><Icon size={16} aria-hidden="true" />{label}</a></li>)}</ul>
  </div>;
}
