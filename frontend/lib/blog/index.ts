import { practiceGuides } from "./practice-guides";
import type { BlogCategory, BlogPost } from "./types";
import { post as aiInterviewAssistant } from "./posts/ai-interview-assistant";
import { post as parakeetAlternatives } from "./posts/parakeet-ai-alternatives";
import { post as finalRoundAlternatives } from "./posts/final-round-ai-alternatives";
import { post as freeAssistant } from "./posts/free-ai-interview-assistant";
import { post as tellMeAboutYourself } from "./posts/tell-me-about-yourself";
import { post as starExamples } from "./posts/star-method-examples";
import { post as salaryExpectations } from "./posts/salary-expectations";
import { post as onlineTips } from "./posts/online-interview-tips";
import { post as groupDiscussion } from "./posts/group-discussion-topics";
import { post as introGenerator } from "./posts/self-introduction-generator";
import { post as copilotComparison } from "./posts/cluely-vs-lockedin-ai";

import { post as mockQuestions } from "./posts/mock-interview-questions";

export type { BlogCategory, BlogPost } from "./types";
export const BLOG_PATH = "/blog";
export const BLOG_TITLE = "Interview Tips & AI Interview Guides";
export const BLOG_DESCRIPTION = "Practise self-introductions, STAR interview answers and placement group discussions. Compare AI interview assistants and learn how to set up a live call.";

/** Every published post, in reading order for the index: tools first, then answers, then tips. */
export const posts: readonly BlogPost[] = [
  aiInterviewAssistant,
  introGenerator,
  mockQuestions,
  copilotComparison,
  tellMeAboutYourself,
  groupDiscussion,
  starExamples,
  parakeetAlternatives,
  finalRoundAlternatives,
  freeAssistant,
  salaryExpectations,
  onlineTips,
  ...practiceGuides,
];

export function postPath(slug: string): string {
  return `${BLOG_PATH}/${slug}`;
}

export function getPost(slug: string): BlogPost | undefined {
  return posts.find(post => post.slug === slug);
}

/** Up to `count` other posts, same category first, so each post links on to related reading. */
export function relatedPosts(slug: string, count = 3): BlogPost[] {
  const current = getPost(slug);
  if (!current) return [];
  const others = posts.filter(post => post.slug !== slug);
  const sameCategory = others.filter(post => post.category === current.category);
  const offset = posts.filter(post => post.category === current.category).indexOf(current);
  const rest = others.filter(post => post.category !== current.category);
  return [...sameCategory.slice(offset), ...sameCategory.slice(0,offset), ...rest].slice(0, count);
}

export function postsByCategory(): { category: BlogCategory; posts: BlogPost[] }[] {
  const order: BlogCategory[] = ["AI interview tools", "Interview answers", "Interview tips", "Campus placements", "Behavioural interviews", "Technical interviews"];
  return order.map(category => ({ category, posts: posts.filter(post => post.category === category) })).filter(group => group.posts.length > 0);
}

/** Formats an ISO date as "29 November 2026" without depending on the server's time zone. */
export function formatPostDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${day} ${months[month - 1]} ${year}`;
}
