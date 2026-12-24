"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { rememberGuideClick } from "@/lib/meta-pixel";

export function GuideLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return <Link href={href} className={className} onNavigate={rememberGuideClick}>{children}</Link>;
}
