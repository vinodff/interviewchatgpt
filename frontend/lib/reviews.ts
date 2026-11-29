/**
 * Customer reviews for the home page's clip gallery. Add only real reviews, each with the reviewer's
 * permission to show their name, photo and words; nothing here is shown until there is a real review.
 * Set `verified` only for someone you have confirmed is a customer, for example a paid account in the
 * admin panel. The rating is the one they gave.
 */
export type Review = {
  name: string;
  /** What they do, for example "SDE II · Bengaluru". */
  role: string;
  /** 1 to 5, as given; halves allowed. */
  rating: number;
  text: string;
  verified: boolean;
  /** A photo in public/reviews, used with their permission. Without one, their initials show. */
  photo?: string;
};

/** Real reviews only. Example shape: { name, role, rating: 5, text, verified: true, photo: "/reviews/name.webp" } */
export const REVIEWS: readonly Review[] = [];

/** Each star's fill, from 0 to 1, for a rating out of 5: 4.5 is four full stars and a half. */
export function starFills(rating: number): number[] {
  const value = Number.isFinite(rating) ? Math.min(5, Math.max(0, rating)) : 0;
  return Array.from({ length: 5 }, (_, index) => Math.min(1, Math.max(0, value - index)));
}

/** "Priya Sharma" → "PS", for a reviewer without a photo. */
export function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]?.toUpperCase() ?? "").join("");
}

/** A rating as the card prints it: "5.0", "4.5". */
export function ratingLabel(rating: number): string {
  const value = Number.isFinite(rating) ? Math.min(5, Math.max(0, rating)) : 0;
  return value.toFixed(1);
}
