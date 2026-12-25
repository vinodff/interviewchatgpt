"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { rememberGuideClick } from "@/lib/meta-pixel";

export function GuideLink({ href, className, children, prefetch }: { href: string; className?: string; children: ReactNode; prefetch?: boolean }) {
  return <Link href={href} className={className} prefetch={prefetch} onNavigate={rememberGuideClick}>{children}</Link>;
}
