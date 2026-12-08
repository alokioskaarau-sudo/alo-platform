
// ALO NOW V4836K
// Reconcile existing tip payments without
// creating a checkout, charge or refund.

import {db} from "../../database/db.js";
import {recoverTipOrderV4836} from "./aloNowTipRecovery.v4836.js";

import {
  reconcileTipPaymentV4836
} from "./aloNowTipReconciliation.v4836.js";

export function validTipAuditLimitV4836(
  value:unknown
):number{

  if(
    typeof value!=="number" ||
    !Number.isSafeInteger(value) ||
    value<1 ||
    value>25
  ){
    throw new Error("INVALID_TIP_AUDIT_LIMIT");
  }

  return value;
}

export function validTipAuditIdentityV4836(
  reference:unknown,
  orderId:unknown
):boolean{

  return (
    typeof reference==="string" &&
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
      .test(reference) &&
    typeof orderId==="string" &&
    /^gid:\/\/shopify\/Order\/[1-9][0-9]*$/
      .test(orderId)
  );
}

let running=false;

export async function auditKnownTipsV4836(
  requestedLimit:number=10
){

  const limit=validTipAuditLimitV4836(
    requestedLimit
  );

  if(
    process.env.ALO_NOW_TIP_RECONCILIATION_READY
      !=="true"
  ){
    throw new Error("TIP_RECONCILIATION_DISABLED");
  }

  if(running){
    throw new Error("TIP_AUDIT_ALREADY_RUNNING");
  }

  running=true;

  try{

    // A durable DB connection lock prevents
    // overlapping audit batches across instances.

    const client=await db.connect();

    let locked=false;

    try{

      const lock=await client.query(`
        SELECT pg_try_advisory_lock(
          48364836
        ) AS acquired
      `);

      locked=lock.rows[0]?.acquired===true;

      if(!locked){
        throw new Error("TIP_AUDIT_ALREADY_RUNNING");
      }

      const result=await client.query(`
        SELECT
          request_id::text,
          checkout_reference::text,
          tip_shopify_order_id,
          draft_order_id,
          original_order_id,
          payment_status,
          refunded_rappen
        FROM alo_now_tip_payments_v4836
        WHERE (
          (
            tip_shopify_order_id IS NOT NULL
            AND draft_order_id IS NOT NULL
            AND capture_reference IS NOT NULL
            AND paid_at IS NOT NULL
            AND payment_status IN ('PAID','PARTIALLY_REFUNDED')
          )
          OR (
            tip_shopify_order_id IS NULL
            AND draft_order_id IS NOT NULL
            AND payment_status IN ('CHECKOUT_READY','CREATE_UNCERTAIN')
          )
          OR (
            draft_order_id IS NULL
            AND payment_status IN ('RESERVED','CREATE_UNCERTAIN')
            AND created_at<NOW()-INTERVAL '2 minutes'
          )
        )
        ORDER BY reconciliation_checked_at ASC NULLS FIRST,
                 request_id ASC
        LIMIT $1
      `,[limit]);

      const report={
        ok:true,
        checked:0,
        confirmed:0,
        pending:0,
        recovered:0,
        changed:0,
        reviewRequired:0,
        items:[] as Array<{
          requestId:string;
          status:string;
          previousStatus:string;
          refundedRappen?:number;
        }>
      };

      for(const row of result.rows){

        report.checked++;

        try{

          // ALO_NOW_V4836L_RECOVERY
          let orderId=row.tip_shopify_order_id;
          let recovered=false;

          if(!orderId){
            if(!row.draft_order_id){
              throw new Error("TIP_DRAFT_CREATION_REVIEW_REQUIRED");
            }

            const found=await recoverTipOrderV4836({
              draftId:row.draft_order_id,
              reference:row.checkout_reference,
              requestId:row.request_id,
              originalOrderId:row.original_order_id
            });

            if(found.status==="PENDING"){
              await client.query(`
                UPDATE alo_now_tip_payments_v4836
                SET reconciliation_checked_at=NOW()
                WHERE request_id=$1::uuid
                  AND tip_shopify_order_id IS NULL
              `,[row.request_id]);

              report.pending++;

              report.items.push({
                requestId:row.request_id,
                status:"AWAITING_PAYMENT",
                previousStatus:row.payment_status
              });

              continue;
            }

            orderId=found.orderId;
            recovered=true;
          }

          if(!validTipAuditIdentityV4836(
            row.checkout_reference,
            orderId
          )){
            throw new Error(
              "TIP_AUDIT_IDENTITY_INVALID"
            );
          }

          const verified=
            await reconcileTipPaymentV4836(
              row.checkout_reference,
              String(orderId)
            );

          await client.query(`
            UPDATE alo_now_tip_payments_v4836
            SET reconciliation_checked_at=NOW(),
                reconciliation_review_required=FALSE
            WHERE request_id=$1::uuid
              AND tip_shopify_order_id=$2
              AND payment_status=$3
              AND refunded_rappen=$4
          `,[
            row.request_id,
            orderId,
            verified.status,
            verified.refundedRappen
          ]);

          report.confirmed++;

          if(recovered)report.recovered++;

          if(
            verified.status!==row.payment_status ||
            verified.refundedRappen!==
              Number(row.refunded_rappen)
          ){
            report.changed++;
          }

          report.items.push({
            requestId:row.request_id,
            status:verified.status,
            previousStatus:row.payment_status,
            refundedRappen:
              verified.refundedRappen
          });

        }catch{

          await client.query(`
            UPDATE alo_now_tip_payments_v4836
            SET reconciliation_checked_at=NOW(),
                reconciliation_review_required=TRUE
            WHERE request_id=$1::uuid
              AND payment_status=$2
              AND refunded_rappen=$3
              AND tip_shopify_order_id
                IS NOT DISTINCT FROM $4::text
          `,[
            row.request_id,
            row.payment_status,
            row.refunded_rappen,
            row.tip_shopify_order_id
          ]);

          report.reviewRequired++;

          report.items.push({
            requestId:row.request_id,
            status:"PAYMENT_REVIEW_REQUIRED",
            previousStatus:row.payment_status
          });

        }
      }

      return report;

    }finally{

      try{

        if(locked){

          const unlocked=await client.query(`
            SELECT pg_advisory_unlock(
              48364836
            ) AS released
          `);

          if(unlocked.rows[0]?.released!==true){
            throw new Error("TIP_AUDIT_UNLOCK_FAILED");
          }
        }

        client.release();

      }catch{

        // Destroy a connection if its lock
        // state cannot be verified.

        client.release(true);

      }
    }

  }finally{

    running=false;

  }
}
