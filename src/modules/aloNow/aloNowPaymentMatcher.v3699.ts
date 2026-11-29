// V3699_VERIFIED_PAYMENT_MATCH
// Only called after a fresh Shopify PAID status check.
// Never creates checkouts, Shopify orders or deliveries.

import {db} from "../../database/db.js";
import {
  readAloNowVerifiedOrderIdentityV3698
} from "./aloNowPaidOrderIdentity.v3698.js";

type OrderInput = Parameters<
  typeof readAloNowVerifiedOrderIdentityV3698
>[0] & {
  tags?: unknown;
};

export async function matchAloNowPaidOrderV3699(
  order: OrderInput
): Promise<
  "NOT_ALO_NOW" | "CONFIRMED" | "ALREADY_CONFIRMED"
> {
  const attributes = Array.isArray(order.noteAttributes)
    ? order.noteAttributes
    : [];

  const hasIdentityMarker = attributes.some(
    (item: unknown) =>
      item !== null &&
      typeof item === "object" &&
      (
        (item as {name?: unknown}).name ===
          "alo_now_request_id" ||
        (item as {name?: unknown}).name ===
          "alo_now_checkout_reference"
      )
  );

  // V3704_BACKWARD_COMPATIBILITY
  // ALO_NOW tags alone do not prove this order belongs
  // to the new request/checkout system.
  // Legacy Shopify orders must remain unaffected.
  if (!hasIdentityMarker) {
    const tags = Array.isArray(order.tags)
      ? order.tags
      : [];

    if (tags.includes("ALO_NOW_V2")) {
      throw new Error(
        "ALO_NOW_PAYMENT_IDENTITY_INVALID"
      );
    }

    return "NOT_ALO_NOW";
  }

  const identity =
    readAloNowVerifiedOrderIdentityV3698(order);

  // An ALO-marked order without complete identity
  // must be reconciled, never silently confirmed.
  if (!identity) {
    throw new Error("ALO_NOW_PAYMENT_IDENTITY_INVALID");
  }

  const client = await db.connect();
  let transaction = false;

  try {
    await client.query("BEGIN");
    transaction = true;

    await client.query(
      "SET LOCAL lock_timeout = '3s'"
    );
    await client.query(
      "SET LOCAL statement_timeout = '12s'"
    );

    // Exact request, reference, ready checkout,
    // amount and payment state. Lock payment row
    // to serialize duplicate Shopify webhooks.
    const result = await client.query<{
      phase: string;
      payment_method: string | null;
      shopify_order_id: string | null;
      capacity_valid: boolean;
    }>(`
      SELECT
        p.phase,
        p.payment_method,
        p.shopify_order_id,
        EXISTS (
          SELECT 1
          FROM public.alo_now_merchant_acceptances m
          WHERE m.request_id = r.id
            AND m.capacity_confirmed_at <= NOW()
            AND m.capacity_confirmed_until > NOW()
            AND (
              (
                r.status = 'DRIVER_ACCEPTED'
                AND r.driver_user_id IS NOT NULL
                AND r.reservation_expires_at > NOW()
                AND m.fulfillment_method = 'ASSIGNED_DRIVER'
                AND m.assigned_driver_id = r.driver_user_id
              )
              OR (
                r.status = 'CONTACTED'
                AND m.fulfillment_method = 'INTERNAL_DELIVERY'
                AND r.driver_user_id IS NULL
              )
            )
        ) AS capacity_valid
      FROM public.alo_now_payment_states p
      JOIN public.alo_now_order_requests r
        ON r.id = p.request_id
      JOIN public.alo_now_checkout_attempts a
        ON a.request_id = r.id
       AND a.checkout_reference = $2::uuid
       AND a.status = 'READY'
       AND a.draft_order_id IS NOT NULL
       AND a.expected_total_chf =
           ($3::numeric(12,2) + $4::numeric(12,2))
      WHERE r.id = $1::uuid
        AND r.archived_at IS NULL
        AND p.payment_method = 'ONLINE'
      FOR UPDATE OF r, p
    `, [
      identity.requestId,
      identity.checkoutReference,
      identity.paidTotalCHF,
      identity.confirmedCodeDiscountCHF
    ]);

    if (result.rows.length !== 1) {
      throw new Error(
        "ALO_NOW_PAYMENT_CHECKOUT_MISMATCH"
      );
    }

    const payment = result.rows[0];

    if (
      payment.phase === "PAYMENT_CONFIRMED" &&
      payment.shopify_order_id ===
        identity.shopifyOrderId
    ) {
      await client.query("COMMIT");
      transaction = false;
      return "ALREADY_CONFIRMED";
    }

    if (
      payment.phase !== "AWAITING_PAYMENT" ||
      payment.shopify_order_id !== null
    ) {
      throw new Error(
        "ALO_NOW_PAYMENT_STATE_CONFLICT"
      );
    }

    // ALO_NOW_V3992_CAPACITY_SAFETY
    // A late payment must be investigated, not
    // silently dispatched without valid capacity.
    if (payment.capacity_valid !== true) {
      throw new Error(
        "ALO_NOW_PAID_CAPACITY_RECONCILIATION_REQUIRED"
      );
    }

    const updated = await client.query(`
      UPDATE public.alo_now_payment_states
      SET phase = 'PAYMENT_CONFIRMED',
          shopify_order_id = $2,
          version = version + 1
      WHERE request_id = $1::uuid
        AND phase = 'AWAITING_PAYMENT'
        AND payment_method = 'ONLINE'
        AND shopify_order_id IS NULL
      RETURNING request_id
    `, [
      identity.requestId,
      identity.shopifyOrderId
    ]);

    if (updated.rowCount !== 1) {
      throw new Error(
        "ALO_NOW_PAYMENT_UPDATE_CONFLICT"
      );
    }

    await client.query("COMMIT");
    transaction = false;

    return "CONFIRMED";
  } catch (error) {
    if (transaction) {
      await client.query("ROLLBACK").catch(
        () => undefined
      );
    }
    throw error;
  } finally {
    client.release();
  }
}
