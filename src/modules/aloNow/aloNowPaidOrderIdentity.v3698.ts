// V3698_ALO_NOW_ORDER_IDENTITY
// Pure validation. No database writes, no Shopify calls.

type Attribute = {
  name?: unknown;
  value?: unknown;
};

type MoneySet = {
  shopMoney?: {
    amount?: unknown;
    currencyCode?: unknown;
  } | null;
} | null;

export type AloNowVerifiedOrderIdentityV3698 = {
  requestId: string;
  checkoutReference: string;
  shopifyOrderId: string;
  paidTotalCHF: string;
  confirmedCodeDiscountCHF: string;
};

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ORDER_ID = /^gid:\/\/shopify\/Order\/[1-9][0-9]*$/;

function toCents(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number")
    return null;

  const raw = String(value);

  if (!/^(0|[1-9][0-9]{0,7})(?:\.[0-9]{1,2})?$/.test(raw))
    return null;

  const [whole, fraction = ""] = raw.split(".");
  const cents = Number(whole) * 100 +
    Number(fraction.padEnd(2, "0"));

  // V3917: A genuinely free Shopify order may have a zero total.
  // This parser is only used AFTER Shopify confirms PAID. The identity
  // and expected_original_total = paid_total + confirmed_code_discount
  // guards below and in V3699 must still succeed.
  return Number.isSafeInteger(cents) && cents >= 0
    ? cents
    : null;
}

function toNonnegativeCents(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value);
  if (!/^(0|[1-9][0-9]{0,7})(?:\.[0-9]{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2,"0"));
  return Number.isSafeInteger(result) ? result : null;
}

export function readAloNowVerifiedOrderIdentityV3698(
  order: {
    id?: unknown;
    displayFinancialStatus?: unknown;
    cancelledAt?: unknown;
    noteAttributes?: unknown;
    currentTotalPriceSet?: MoneySet;
    totalPriceSet?: MoneySet;
    totalDiscountsSet?: MoneySet;
    totalOutstandingSet?: MoneySet;
    totalRefundedSet?: MoneySet;
    discountCodes?: unknown;
  }
): AloNowVerifiedOrderIdentityV3698 | null {
  if (
    typeof order.id !== "string" ||
    !ORDER_ID.test(order.id) ||
    order.displayFinancialStatus !== "PAID" ||
    order.cancelledAt !== null ||
    !Array.isArray(order.noteAttributes)
  ) return null;


  // ALO_NOW_V3987_PAYMENT_COMPLETENESS
  const outstanding = order.totalOutstandingSet?.shopMoney;
  const refunded = order.totalRefundedSet?.shopMoney;

  if (
    outstanding?.currencyCode !== "CHF" ||
    refunded?.currencyCode !== "CHF" ||
    toNonnegativeCents(outstanding.amount) !== 0 ||
    toNonnegativeCents(refunded.amount) !== 0
  ) return null;

  const keys = [
    "alo_now_request_id",
    "alo_now_checkout_reference"
  ];

  const found = new Map<string, string>();

  for (const candidate of order.noteAttributes) {
    if (!candidate || typeof candidate !== "object")
      continue;

    const attribute = candidate as Attribute;

    if (typeof attribute.name !== "string" ||
        !keys.includes(attribute.name))
      continue;

    if (
      found.has(attribute.name) ||
      typeof attribute.value !== "string" ||
      !UUID.test(attribute.value)
    ) return null;

    found.set(attribute.name, attribute.value);
  }

  const requestId = found.get(keys[0]);
  const checkoutReference = found.get(keys[1]);

  if (!requestId || !checkoutReference)
    return null;

  const money =
    order.currentTotalPriceSet?.shopMoney ??
    order.totalPriceSet?.shopMoney;

  if (money?.currencyCode !== "CHF")
    return null;

  const cents = toCents(money.amount);
  if (cents === null) return null;

  // Shopify has actually accepted discount codes only if it sends
  // code(s) AND a CHF discount on the verified paid order.
  // No discount: preserve the V3699 exact-total invariant.
  const codes = order.discountCodes;
  if (!Array.isArray(codes) ||
      codes.some(code => typeof code !== "string" ||
        code.trim().length === 0 || code.length > 128)) return null;
  const discounts = order.totalDiscountsSet?.shopMoney;
  if (!discounts || discounts.currencyCode !== "CHF") return null;
  const rawDiscount = toNonnegativeCents(discounts.amount);
  if (rawDiscount === null) return null;
  if ((rawDiscount > 0 && codes.length === 0) ||
      (rawDiscount === 0 && codes.length > 0)) return null;
  const originalCents = cents + rawDiscount;
  if (!Number.isSafeInteger(originalCents) || originalCents <= 0 ||
      originalCents > 9999999999) return null;

  return {
    requestId,
    checkoutReference,
    shopifyOrderId: order.id,
    paidTotalCHF: (cents / 100).toFixed(2),
    confirmedCodeDiscountCHF: (rawDiscount / 100).toFixed(2)
  };
}
