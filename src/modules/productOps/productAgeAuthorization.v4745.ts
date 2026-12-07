export function canConfirmProductAgeReview(
  actor: unknown
): boolean {

  if (
    !actor ||
    typeof actor !== "object" ||
    Array.isArray(actor)
  ) {
    return false;
  }

  const user = actor as Record<string, unknown>;

  return (
    user.active === true &&
    user.role === "ADMIN"
  );
}

export function requiresProductAgeReviewAuthorization(
  requested: unknown
): boolean {
  return requested === true;
}

export function decideProductAgeUpdate(
  input: {
    actor: unknown;
    requestedReview: unknown;
    requestedAge: unknown;
    existingAge: unknown;
    existingReviewedAt: unknown;
  },
  now = Date.now()
): "PRESERVE" | "CONFIRM" | "FORBIDDEN" | "INVALID" {

  if (input.requestedReview !== true) {
    return "PRESERVE";
  }

  const age = input.requestedAge;

  if (
    age !== "NONE" &&
    age !== "AGE_16" &&
    age !== "AGE_18"
  ) {
    return "INVALID";
  }

  const previousTimestamp =
    input.existingReviewedAt instanceof Date
      ? input.existingReviewedAt.getTime()
      : typeof input.existingReviewedAt === "string"
        ? Date.parse(input.existingReviewedAt)
        : NaN;

  const alreadyReviewed =
    input.existingAge === age &&
    Number.isFinite(previousTimestamp) &&
    previousTimestamp <= now;

  if (alreadyReviewed) {
    // Preserve authoritative database evidence.
    // An ordinary edit must not renew the review.
    return "PRESERVE";
  }

  return canConfirmProductAgeReview(input.actor)
    ? "CONFIRM"
    : "FORBIDDEN";
}
