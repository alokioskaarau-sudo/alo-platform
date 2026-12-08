// ALO_NOW_V4814_OPERATIONAL_STATUS
// Pure status projection.
// No payment, claim, inventory or delivery mutations.

export type OperationalInputV4814 = {
  requestStatus?: unknown;
  paymentPhase?: unknown;
  paymentMethod?: unknown;
  paymentEvidence?: unknown;
  paymentCheckFailed?: boolean;
  deliveryStatus?: unknown;
  packStatus?: unknown;
  driverId?: unknown;
  packOwnerId?: unknown;
  viewerId?: unknown;
  archived?: boolean;
  identityConflict?: boolean;
};

const text = (value: unknown): string =>
  String(value ?? "").trim().toUpperCase();

const identity = (value: unknown): string =>
  String(value ?? "").trim();

export function deriveOperationalStatusV4814(
  input: OperationalInputV4814
) {
  const request = text(input.requestStatus);
  const phase = text(input.paymentPhase);
  const method = text(input.paymentMethod);
  const delivery = text(input.deliveryStatus);
  const pack = text(input.packStatus);

  const driver = identity(input.driverId);
  const viewer = identity(input.viewerId);
  const owner = identity(input.packOwnerId);

  const assignedToMe =
    driver !== "" && viewer !== "" && driver === viewer;

  const cancelled =
    delivery === "CANCELLED" ||
    ["CANCELLED", "REJECTED", "EXPIRED"].includes(request);

  const archived = input.archived === true;

  const verified =
    !cancelled &&
    !archived &&
    !input.identityConflict &&
    !input.paymentCheckFailed &&
    phase === "PAYMENT_CONFIRMED" &&
    method === "ONLINE" &&
    input.paymentEvidence === "ONLINE_PAYMENT_VERIFIED";

  const paymentStatus =
    cancelled || archived
      ? "HISTORICAL"
      : input.identityConflict
        ? "REVIEW_REQUIRED"
        : input.paymentCheckFailed
          ? "UNAVAILABLE"
          : verified
            ? "VERIFIED"
            : phase === "PAYMENT_CONFIRMED"
              ? "CONFIRMATION_REVIEW"
              : phase === "AWAITING_PAYMENT"
                ? "AWAITING_PAYMENT"
                : "NOT_CONFIRMED";

  let stage = "REQUEST_RECEIVED";

  if (cancelled) {
    stage = "CANCELLED";
  } else if (
    delivery === "DELIVERED" &&
    pack === "COMPLETED"
  ) {
    stage = "COMPLETED";
  } else if (delivery === "DELIVERED") {
    stage = "DELIVERED_REVIEW";
  } else if (archived) {
    stage = "ARCHIVED";
  } else if (input.identityConflict) {
    stage = "REVIEW_REQUIRED";
  } else if (delivery === "ON_THE_WAY") {
    stage = "IN_DELIVERY";
  } else if (delivery === "PICKED_UP") {
    stage = "PICKED_UP";
  } else if (delivery === "READY_FOR_PICKUP") {
    stage = "READY_FOR_PICKUP";
  } else if (
    pack === "PACKED" ||
    pack === "READY_TO_SHIP"
  ) {
    stage = "PACKED";
  } else if (pack === "PACKING") {
    stage = "PACKING";
  } else if (verified) {
    stage = driver
      ? "PAID_ASSIGNED"
      : "PAID_WAITING_FOR_DRIVER";
  } else if (phase === "PAYMENT_CONFIRMED") {
    stage = "PAYMENT_REVIEW";
  } else if (phase === "AWAITING_PAYMENT") {
    stage = "AWAITING_PAYMENT";
  } else if (
    driver || request === "DRIVER_ACCEPTED"
  ) {
    stage = "DRIVER_ACCEPTED";
  } else if (
    request === "DRIVER_OFFERED" ||
    delivery === "WAITING_FOR_DRIVER"
  ) {
    stage = "WAITING_FOR_DRIVER";
  }

  const mayRequestPacking =
    verified &&
    assignedToMe &&
    delivery === "DRIVER_ASSIGNED" &&
    (pack === "NEW" || pack === "PACKING") &&
    (!owner || owner === viewer);

  return {
    stage,
    paymentStatus,
    verified,
    assignedToMe,
    mayRequestPacking,
    mayEditPackItems:
      mayRequestPacking &&
      owner === viewer &&
      pack === "PACKING",
    completed: stage === "COMPLETED"
  };
}
