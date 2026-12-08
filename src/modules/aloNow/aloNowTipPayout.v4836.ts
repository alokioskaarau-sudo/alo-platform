// ALO_NOW_V4836N_PAYOUT_ACCOUNTING

import {db} from "../../database/db.js";

function safeRappen(value:unknown):number{

  if(
    typeof value!=="number" &&
    typeof value!=="string"
  ){
    throw new Error("INVALID_MONEY");
  }

  if(!/^[0-9]+$/.test(String(value))){
    throw new Error("INVALID_MONEY");
  }

  const result=Number(value);

  if(!Number.isSafeInteger(result)){
    throw new Error("INVALID_MONEY");
  }

  return result;
}

export function calculateTipPayoutBalanceV4836(
  gross:unknown,
  refunded:unknown,
  paidOut:unknown,
  reviewRequired:unknown,
  stalePayment:unknown
){

  const grossRappen=safeRappen(gross);
  const refundedRappen=safeRappen(refunded);
  const paidOutRappen=safeRappen(paidOut);

  if(refundedRappen>grossRappen){
    throw new Error("INVALID_REFUND_TOTAL");
  }

  if(
    typeof reviewRequired!=="boolean" ||
    typeof stalePayment!=="boolean"
  ){
    throw new Error("INVALID_REVIEW_STATE");
  }

  const netRappen=grossRappen-refundedRappen;

  const balanceRappen=netRappen-paidOutRappen;

  const payoutBlocked=
    reviewRequired ||
    stalePayment ||
    balanceRappen<0;

  const eligibleRappen=payoutBlocked
    ?0
    :Math.max(0,balanceRappen);

  return {
    grossRappen,
    refundedRappen,
    netRappen,
    paidOutRappen,
    balanceRappen,
    eligibleRappen,
    reviewRequired,
    stalePayment,
    payoutBlocked
  };
}

export async function readTipPayoutBalanceV4836(
  driverUserId:string
){

  if(!/^[1-9][0-9]*$/.test(driverUserId)){
    throw new Error("INVALID_DRIVER_ID");
  }

  const result=await db.query(`
    WITH tips AS (
      SELECT
        COALESCE(SUM(amount_rappen) FILTER (
          WHERE payment_status IN (
            'PAID','PARTIALLY_REFUNDED','REFUNDED'
          )
          AND paid_at IS NOT NULL
          AND capture_reference IS NOT NULL
          AND draft_order_id IS NOT NULL
          AND tip_shopify_order_id IS NOT NULL
        ),0)::text AS gross,

        COALESCE(SUM(refunded_rappen) FILTER (
          WHERE payment_status IN (
            'PAID','PARTIALLY_REFUNDED','REFUNDED'
          )
          AND paid_at IS NOT NULL
          AND capture_reference IS NOT NULL
          AND draft_order_id IS NOT NULL
          AND tip_shopify_order_id IS NOT NULL
        ),0)::text AS refunded,

        COALESCE(BOOL_OR(
          reconciliation_review_required
        ),FALSE) AS review_required,

        COALESCE(BOOL_OR(
          payment_status IN (
            'PAID','PARTIALLY_REFUNDED'
          )
          AND (
            reconciliation_checked_at IS NULL
            OR reconciliation_checked_at <
              NOW()-INTERVAL '15 minutes'
          )
        ),FALSE) AS stale_payment

      FROM alo_now_tip_payments_v4836

      WHERE driver_user_id::text=$1
    ),

    payouts AS (
      SELECT
        COALESCE(SUM(amount_rappen),0)::text
          AS paid_out
      FROM alo_now_tip_payouts_v4836
      WHERE driver_user_id::text=$1
    )

    SELECT
      tips.gross,
      tips.refunded,
      tips.review_required,
      tips.stale_payment,
      payouts.paid_out

    FROM tips
    CROSS JOIN payouts
  `,[driverUserId]);

  if(result.rows.length!==1){
    throw new Error("TIP_BALANCE_UNAVAILABLE");
  }

  const row=result.rows[0];

  const balance=calculateTipPayoutBalanceV4836(
    row.gross,
    row.refunded,
    row.paid_out,
    row.review_required,
    row.stale_payment
  );

  return {
    ok:true,
    currency:"CHF",
    driverUserId,
    ...balance,

    // Read-only accounting foundation.
    // No transfer or payout-recording route yet.

    payoutEnabled:false,
    availableForPayoutRappen:0
  };
}
