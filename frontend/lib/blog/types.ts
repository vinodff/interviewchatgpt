import type { ComponentType } from "react";
import type { FaqEntry } from "@/lib/seo";

export type BlogCategory = "AI interview tools" | "Interview answers" | "Interview tips" | "Behavioural interviews" | "Campus placements" | "Technical interviews";

export type BlogPost = {
  slug: string;
  /** The page's H1. */
  title: string;
  /** The <title> tag: under 60 characters, primary keyword first. */
  seoTitle: string;
  /** Meta description: 110 to 160 characters. */
  description: string;
  category: BlogCategory;
  keywords: readonly string[];
  /** ISO dates (YYYY-MM-DD). */
  published: string;
  updated: string;
  readingMinutes: number;
  /** The direct answer, shown first: what a searcher came for, in two or three sentences. */
  summary: string;
  /** Shown at the end of the post and sent as FAQPage structured data. */
  faq: readonly FaqEntry[];
  Body: ComponentType;
};
