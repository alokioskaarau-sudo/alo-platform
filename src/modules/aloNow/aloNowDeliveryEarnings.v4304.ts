/**
 * ALO NOW V4304
 * Server-side delivery earnings calculation.
 * Read-only. No booking and no payout.
 */

import { db } from "../../database/db.js";

import {
  quoteDriverCommissionV4303
} from "./aloNowDriverTariff.v4303.js";

export async function readDeliveryEarningsV4304(
  orderId: string,
  driverUserId: string,
  workspace: string
) {

  if (
    !/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/.test(orderId) ||
    !/^[1-9][0-9]*$/.test(driverUserId) ||
    !["AARAU","OLTEN"].includes(workspace)
  ) {
    throw new Error("INVALID_EARNINGS_SCOPE");
  }

  const result = await db.query(`
    SELECT

      d.shopify_order_id,
      d.delivery_status,
      d.delivered_at,
      r.road_distance_km,

      q.status AS quote_status,
      q.driver_user_id AS quote_driver,
      q.workspace AS quote_workspace,
      q.currency AS quote_currency,
      q.tariff_version AS quote_tariff,
      q.quoted_commission_rappen AS locked_amount,

      (
        SELECT COUNT(*)
        FROM alo_now_driver_finance_events f
        WHERE f.order_id=d.shopify_order_id
          AND f.event_type='COMMISSION_EARNED'
      ) AS booking_count,

      (
        SELECT SUM(f.amount_rappen)
        FROM alo_now_driver_finance_events f
        WHERE f.order_id=d.shopify_order_id
          AND f.driver_user_id=$2
          AND f.workspace=$3
          AND f.currency='CHF'
          AND f.event_type='COMMISSION_EARNED'
      ) AS booked_amount

    FROM alo_now_deliveries d

    JOIN alo_now_payment_states p
      ON p.shopify_order_id=d.shopify_order_id

    JOIN alo_now_order_requests r
      ON r.id=p.request_id

    JOIN order_fulfillment_workflow w
      ON w.shopify_order_id=d.shopify_order_id

    LEFT JOIN alo_now_driver_commission_quotes_v1860 q
      ON q.order_id=d.shopify_order_id

    WHERE d.shopify_order_id=$1

      AND d.assigned_driver_user_id::text=$2

      AND d.fulfillment_workspace=$3

      AND r.workspace=$3

      AND (
        r.driver_user_id::text=$2
        OR (
          r.driver_user_id IS NULL
          AND r.quote_status='MANUAL_APPROVAL'
          AND r.status='CONTACTED'
        )
      )
      -- ALO_NOW_V4320_MANUAL_COMMISSION
      AND d.cancelled_at IS NULL

      AND d.delivery_status='DELIVERED'

      AND d.delivered_at IS NOT NULL

      AND p.phase='PAYMENT_CONFIRMED'

      AND p.payment_method='ONLINE'

      AND w.pack_status='COMPLETED'

  `,[orderId,driverUserId,workspace]);

  const blocked=(reason:string)=>({
    orderId,
    currency:"CHF",
    status:"VERIFICATION_REQUIRED",
    reason,
    calculatedCommissionRappen:null,
    bookedCommissionRappen:null,
    tipRappen:null,
    payoutEnabled:false
  });

  if(result.rows.length!==1){
    return blocked("DELIVERY_NOT_VERIFIED");
  }

  const row=result.rows[0];

  const km=Number(row.road_distance_km);

  if(!Number.isFinite(km)||km<=0){
    return blocked("DISTANCE_REQUIRED");
  }

  const distanceMetres=Math.round(km*1000);

  const quote=
    quoteDriverCommissionV4303(distanceMetres);

  let calculated=quote.quotedCommissionRappen;

  let tariffVersion: string=quote.tariffVersion;

  if(row.quote_status!=null){

    const amount=Number(row.locked_amount);

    if(
      row.quote_status!=="LOCKED" ||
      String(row.quote_driver)!==driverUserId ||
      row.quote_workspace!==workspace ||
      row.quote_currency!=="CHF" ||
      !Number.isSafeInteger(amount) ||
      amount<=0 ||
      amount>900 ||
      !row.quote_tariff
    ){
      return blocked("COMMISSION_QUOTE_REVIEW");
    }

    calculated=amount;
    tariffVersion=String(row.quote_tariff);

  }

  const count=Number(row.booking_count);

  const booked=row.booked_amount==null
    ? null
    : Number(row.booked_amount);

  if(
    !Number.isSafeInteger(count) ||
    count<0 ||
    count>1 ||
    (count===1 && booked!==calculated)
  ){
    return blocked("COMMISSION_BOOKING_REVIEW");
  }

  return {
    orderId,
    currency:"CHF",
    distanceMetres,
    tariffVersion,

    status:count===1
      ? "BOOKING_PRESENT"
      : "CALCULATED_PENDING_BOOKING",

    calculatedCommissionRappen:calculated,

    bookedCommissionRappen:
      count===1 ? booked : null,

    tipRappen:null,

    // Never infer payout authorization
    // from a calculated amount.
    payoutEnabled:false
  };
}
