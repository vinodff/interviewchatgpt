import type { CSSProperties } from "react";
import Image from "next/image";
import { BadgeCheck, Star } from "lucide-react";
import { initialsOf, ratingLabel, starFills, type Review } from "@/lib/reviews";

/** Five stars filled to the rating; a half rating fills half a star. */
export function Stars({ rating, size = 15 }: { rating: number; size?: number }) {
  return <span className="dr-stars" role="img" aria-label={`Rated ${ratingLabel(rating)} out of 5`}>
    {starFills(rating).map((fill, index) => <span key={index} className="dr-star" style={{ "--fill": `${fill * 100}%` } as CSSProperties}>
      <Star size={size} aria-hidden="true" />
      <Star size={size} className="dr-star-on" aria-hidden="true" />
    </span>)}
  </span>;
}

/** The reviewer's photo (or initials), name, verified mark and role. */
function Reviewer({ review }: { review: Review }) {
  return <span className="dr-reviewer">
    {review.photo
      ? <Image src={review.photo} alt="" width={38} height={38} className="dr-avatar" />
      : <span className="dr-avatar" aria-hidden="true">{initialsOf(review.name)}</span>}
    <span>
      <strong>{review.name}{review.verified && <span className="dr-verified" title="Verified customer"><BadgeCheck size={15} aria-hidden="true" /><span className="sr-only">Verified customer</span></span>}</strong>
      <small>{review.role}</small>
    </span>
  </span>;
}

/** A text review in the gallery. */
export function ReviewCard({ review }: { review: Review }) {
  return <figure className="dr-frame dr-review">
    <Stars rating={review.rating} />
    <blockquote>{review.text}</blockquote>
    <figcaption><Reviewer review={review} /></figcaption>
  </figure>;
}

/** The review a clip's person gave, over the bottom of their clip. */
export function ReviewOverlay({ review }: { review: Review }) {
  return <figure className="dr-overlay">
    <span className="dr-overlay-rating"><Stars rating={review.rating} size={14} /><strong>{ratingLabel(review.rating)}</strong></span>
    <blockquote>{review.text}</blockquote>
    <figcaption><Reviewer review={review} /></figcaption>
  </figure>;
}
