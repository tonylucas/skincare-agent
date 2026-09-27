import type { ReactNode } from "react";

import type { CauseReview } from "@/api/types";
import { Badge } from "@/components/Badge";
import { Plate } from "@/components/Plate";
import { PlateItem } from "@/components/PlateItem";
import { Text } from "@/components/Text";
import type { Tone } from "@/lib/level";

import { Section } from "./Section";

// Colour only: the text is status_label, ready-made by the API.
const TONES: Record<CauseReview["status"], Tone> = {
  corrigée: "high",
  partielle: "mid",
  intacte: "low",
};

/** "Cause par cause": how the new routine answers each cause of the baseline. */
/** "1 corrigée sur 3": a count of the reviews' statuses, not a label. */
export function fixedTally(reviews: readonly CauseReview[]): string {
  const fixed = reviews.filter((review) => review.status === "corrigée").length;
  return `${fixed} ${fixed > 1 ? "corrigées" : "corrigée"} sur ${reviews.length}`;
}

export function CauseReviewList({
  reviews,
  children,
}: {
  reviews: readonly CauseReview[];
  /** Under the plate, inside the section (V2-Revue's "aucun nouveau problème"). */
  children?: ReactNode;
}) {
  if (!reviews.length) return null;
  return (
    <Section title="Cause par cause" aside={fixedTally(reviews)}>
      <Plate>
        {reviews.map((review, i) => (
          <PlateItem key={i} className="gap-1.5">
            <Badge label={review.status_label} tone={TONES[review.status]} className="self-start" />
            <Text variant="callout" strong>
              {review.label}
            </Text>
            {review.detail ? <Text variant="cap">{review.detail}</Text> : null}
          </PlateItem>
        ))}
      </Plate>
      {children}
    </Section>
  );
}
