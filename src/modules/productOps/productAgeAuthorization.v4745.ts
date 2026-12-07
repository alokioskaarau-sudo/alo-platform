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
