// ALO_NOW_V4836N3
// Unified driver tip account projection.
// No actual payout execution.

import {db} from "../../database/db.js";

import {
  calculateTipPayoutBalanceV4836
} from "./aloNowTipPayout.v4836.js";

function money(value:unknown):number{

  if(
    typeof value!=="number" &&
    typeof value!=="string"
  ){
    throw new Error("INVALID_TIP_AMOUNT");
  }

  if(!/^[0-9]+$/.test(String(value))){
    throw new Error("INVALID_TIP_AMOUNT");
  }

  const n=Number(value);

  if(!Number.isSafeInteger(n)||n<0){
    throw new Error("INVALID_TIP_AMOUNT");
  }

  return n;
}

function signedMoney(value:number):number{

  if(!Number.isSafeInteger(value)){
    throw new Error("INVALID_TIP_BALANCE");
  }

  return value;
}

export async function readTipAccountV4836(
  driverUserId:string|null
){

  if(
    driverUserId!==null &&
    !/^[1-9][0-9]*$/.test(driverUserId)
  ){
    throw new Error("INVALID_DRIVER_SCOPE");
  }

  const client=await db.connect();

  try{

    await client.query(
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
    );

    const totals=await client.query(`
      WITH scoped_tips AS (
        SELECT *
        FROM alo_now_tip_payments_v4836
        WHERE ($1::text IS NULL
          OR driver_user_id::text=$1)
      ),

      verified_tips AS (
        SELECT *
        FROM scoped_tips
        WHERE payment_status IN (
          'PAID','PARTIALLY_REFUNDED','REFUNDED'
        )
        AND paid_at IS NOT NULL
        AND capture_reference IS NOT NULL
        AND draft_order_id IS NOT NULL
        AND tip_shopify_order_id IS NOT NULL
        AND currency='CHF'
      ),

      tip_totals AS (
        SELECT
          driver_user_id,
          COUNT(*)::int AS payments,
          SUM(amount_rappen) AS gross,
          SUM(refunded_rappen) AS refunded
        FROM verified_tips
        GROUP BY driver_user_id
      ),

      review_totals AS (
        SELECT
          driver_user_id,
          BOOL_OR(
            reconciliation_review_required
            OR payment_status IN (
              'RESERVED','CREATE_UNCERTAIN'
            )
          ) AS review_required,
          BOOL_OR(
            payment_status IN (
              'PAID','PARTIALLY_REFUNDED'
            )
            AND (
              reconciliation_checked_at IS NULL
              OR reconciliation_checked_at <
                NOW()-INTERVAL '15 minutes'
            )
          ) AS stale_payment
        FROM scoped_tips
        GROUP BY driver_user_id
      ),

      payout_totals AS (
        SELECT
          driver_user_id,
          SUM(amount_rappen) AS paid_out
        FROM alo_now_tip_payouts_v4836
        WHERE ($1::text IS NULL
          OR driver_user_id::text=$1)
          AND currency='CHF'
        GROUP BY driver_user_id
      ),

      driver_ids AS (
        SELECT driver_user_id FROM tip_totals
        UNION
        SELECT driver_user_id FROM payout_totals
        UNION
        SELECT driver_user_id FROM review_totals
      )

      SELECT
        ids.driver_user_id::text AS driver_id,
        COALESCE(t.payments,0) AS payments,
        COALESCE(t.gross,0)::text AS gross,
        COALESCE(t.refunded,0)::text AS refunded,
        COALESCE(p.paid_out,0)::text AS paid_out,
        COALESCE(r.review_required,FALSE)
          AS review_required,
        COALESCE(r.stale_payment,FALSE)
          AS stale_payment
      FROM driver_ids ids
      LEFT JOIN tip_totals t
        USING(driver_user_id)
      LEFT JOIN payout_totals p
        USING(driver_user_id)
      LEFT JOIN review_totals r
        USING(driver_user_id)
      ORDER BY ids.driver_user_id
    `,[driverUserId]);

    const drivers=totals.rows.map(row=>{

      const balance=calculateTipPayoutBalanceV4836(
        row.gross,
        row.refunded,
        row.paid_out,
        row.review_required,
        row.stale_payment
      );

      return {
        driverUserId:String(row.driver_id),
        payments:money(row.payments),
        ...balance,
        payoutEnabled:false,
        availableForPayoutRappen:0
      };
    });

    const grossRappen=money(
      drivers.reduce(
        (n,x)=>n+x.grossRappen,0
      )
    );

    const refundedRappen=money(
      drivers.reduce(
        (n,x)=>n+x.refundedRappen,0
      )
    );

    const paidOutRappen=money(
      drivers.reduce(
        (n,x)=>n+x.paidOutRappen,0
      )
    );

    const balanceRappen=signedMoney(
      grossRappen-refundedRappen-paidOutRappen
    );

    const summary={
      grossRappen,
      refundedRappen,
      paidOutRappen,
      balanceRappen
    };

    const transactions=await client.query(`
      SELECT
        t.checkout_reference::text AS id,
        t.driver_user_id::text AS driver_user_id,
        d.shopify_order_name,
        t.amount_rappen,
        t.refunded_rappen,
        t.payment_status,
        t.paid_at,
        t.created_at,
        t.reconciliation_review_required
      FROM alo_now_tip_payments_v4836 t
      JOIN alo_now_deliveries d
        ON d.id=t.delivery_id
        AND d.shopify_order_id=t.original_order_id
      WHERE
        ($1::text IS NULL
          OR t.driver_user_id::text=$1)
        AND t.payment_status IN (
          'PAID','PARTIALLY_REFUNDED','REFUNDED'
        )
        AND t.paid_at IS NOT NULL
        AND t.capture_reference IS NOT NULL
        AND t.draft_order_id IS NOT NULL
        AND t.tip_shopify_order_id IS NOT NULL
        AND t.currency='CHF'
      ORDER BY t.paid_at DESC
      LIMIT 100
    `,[driverUserId]);

    const payouts=await client.query(`
      SELECT
        id::text,
        driver_user_id::text,
        amount_rappen,
        method,
        paid_at,
        created_at
      FROM alo_now_tip_payouts_v4836
      WHERE ($1::text IS NULL
        OR driver_user_id::text=$1)
        AND currency='CHF'
      ORDER BY paid_at DESC,id DESC
      LIMIT 100
    `,[driverUserId]);

    await client.query("COMMIT");

    return {
      ok:true,
      currency:"CHF",
      ...summary,
      summary,
      drivers,
      transactions:transactions.rows,
      payouts:payouts.rows,

      // ALO_NOW_V4836N6
      payoutRecordingEnabled:
        driverUserId===null &&
        process.env.ALO_NOW_TIP_PAYOUT_RECORD_ENABLED==="true",
      reviewRequired:drivers.some(
        d=>d.reviewRequired
      ),
      stalePayment:drivers.some(
        d=>d.stalePayment
      ),
      payoutEnabled:false,
      availableForPayoutRappen:0
    };

  }catch(error){

    await client.query("ROLLBACK");

    throw error;

  }finally{

    client.release();

  }
}
