export type ProductAgeClass =
  "NONE" | "AGE_16" | "AGE_18";

export function resolveProductAgeEvidence(
  age: unknown,
  reviewedAt: unknown,
  now = Date.now()
): {
  ageRequirement: ProductAgeClass | null;
  ageRequirementReviewedAt: string | null;
  ageRequirementReviewed: boolean;
  internalGroup: ProductAgeClass | "UNKNOWN";
} {
  const unknown = {
    ageRequirement: null,
    ageRequirementReviewedAt: null,
    ageRequirementReviewed: false,
    internalGroup: "UNKNOWN" as const
  };

  if (
    age !== "NONE" &&
    age !== "AGE_16" &&
    age !== "AGE_18"
  ) {
    return unknown;
  }

  const date =
    reviewedAt instanceof Date
      ? reviewedAt.getTime()
      : typeof reviewedAt === "string"
        ? Date.parse(reviewedAt)
        : NaN;

  if (
    !Number.isFinite(date) ||
    date > now
  ) {
    return unknown;
  }

  return {
    ageRequirement: age,
    ageRequirementReviewedAt:
      new Date(date).toISOString(),
    ageRequirementReviewed: true,
    internalGroup: age
  };
}
