import { REVIEWS, type Review } from "./reviews";

/**
 * Short clips for the home page gallery: InterviewWin on a phone beside the interview call.
 * Clips live in public/reels as <slug>.mp4 (540×960, silent) and <slug>.webp (poster).
 */
export type DemoReel = {
  slug: string;
  /** The round or subject, for screen readers and the gallery's dots. */
  topic: string;
  /** What is asked in the clip, read out by screen readers. */
  question: string;
  /**
   * The review this clip's person gave, shown over the clip: only when the person in it is a real
   * customer who gave it, with their permission.
   */
  review?: Review;
};

export const DEMO_REELS: readonly DemoReel[] = [
  { slug: "python", topic: "Python", question: "What is Python?" },
  { slug: "javascript", topic: "JavaScript", question: "What is JavaScript?" },
  { slug: "sql-nosql", topic: "Databases", question: "What's the difference between SQL and NoSQL?" },
  { slug: "polymorphism", topic: "OOP", question: "What is polymorphism?" },
  { slug: "rest-api", topic: "APIs", question: "What is a REST API?" },
  { slug: "java-jdk", topic: "Java", question: "What's the difference between JDK, JRE and JVM?" },
];

export type RingItem = { kind: "reel"; reel: DemoReel } | { kind: "review"; review: Review };

/** The gallery's order: clips with a text review after each one while reviews last. */
export function ringItems(reels: readonly DemoReel[] = DEMO_REELS, reviews: readonly Review[] = REVIEWS): RingItem[] {
  const items: RingItem[] = [];
  const queue = [...reviews];
  reels.forEach(reel => {
    items.push({ kind: "reel", reel });
    const review = queue.shift();
    if (review) items.push({ kind: "review", review });
  });
  queue.forEach(review => items.push({ kind: "review", review }));
  return items;
}

/** How many times the looping gallery repeats its cards, so the curve is full on both sides. */
export function ringCopies(unique: number, minimumCards = 12): number {
  if (unique <= 0) return 0;
  return Math.max(2, Math.ceil(minimumCards / unique));
}

/** A card's distance from the focus on a looping gallery of `total` cards, the shorter way round. */
export function loopOffset(index: number, position: number, total: number): number {
  if (total <= 0) return 0;
  const half = total / 2;
  return ((((index - position + half) % total) + total) % total) - half;
}

/**
 * Cards drifting behind the gallery: interview questions InterviewWin answers (styled as questions,
 * never as reviews), stills of the clips, and real reviews once there are any. Dealt round-robin into columns.
 */
export type BackdropCard = { kind: "question"; text: string } | { kind: "review"; review: Review } | { kind: "clip"; slug: string };

export function backdropColumns(questions: readonly string[], reviews: readonly Review[], columns: number, clips: readonly string[] = []): BackdropCard[][] {
  const cards: BackdropCard[] = [];
  const longest = Math.max(questions.length, reviews.length, clips.length);
  for (let index = 0; index < longest; index++) {
    if (index < reviews.length) cards.push({ kind: "review", review: reviews[index] });
    if (index < questions.length) cards.push({ kind: "question", text: questions[index] });
    if (index < clips.length) cards.push({ kind: "clip", slug: clips[index] });
  }
  const count = Math.max(1, Math.floor(columns));
  return Array.from({ length: count }, (_, column) => cards.filter((_, index) => index % count === column));
}

/** How far the page has scrolled through a pinned section, from 0 to 1. */
export function reelProgress(scrollY: number, sectionTop: number, sectionHeight: number, viewportHeight: number): number {
  const travel = sectionHeight - viewportHeight;
  if (!(travel > 0)) return 0;
  return Math.min(1, Math.max(0, (scrollY - sectionTop) / travel));
}

/** The card in focus at this progress: the one nearest the middle of the screen. */
export function reelIndex(progress: number, count: number): number {
  if (count <= 1 || !Number.isFinite(progress)) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(progress * (count - 1))));
}

/** The progress that puts card `index` in focus, for jumping to a card. */
export function reelProgressFor(index: number, count: number): number {
  if (count <= 1) return 0;
  return Math.min(1, Math.max(0, index / (count - 1)));
}

/** The curved gallery: cards stand on the inside of a cylinder, the one in focus farthest away. */
export type RingGeometry = { radius: number; depth: number; step: number; fadeFrom: number; fadeTo: number };

/** Where card `offset` places sit from the focus (fractional while scrolling): its turn and how visible it is. */
export function ringPlacement(offset: number, geometry: RingGeometry): { angle: number; opacity: number } {
  const angle = -offset * geometry.step;
  const distance = Math.abs(angle);
  if (distance <= geometry.fadeFrom) return { angle, opacity: 1 };
  if (distance >= geometry.fadeTo) return { angle, opacity: 0 };
  const share = (distance - geometry.fadeFrom) / (geometry.fadeTo - geometry.fadeFrom);
  return { angle, opacity: 1 - share * share * (3 - 2 * share) };
}
