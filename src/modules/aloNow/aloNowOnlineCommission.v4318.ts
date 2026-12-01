import {
  verifyCommissionEvidenceV4325
} from "./aloNowCommissionEvidence.v4325.js";

/**
 * ALO NOW V4318
 *
 * Internal online commission booking.
 * No cash shift required.
 * No HTTP endpoint.
 * No automatic payout.
 *
 * Requires an independently verified payment
 * and final delivery evidence.
 */

import { randomUUID } from "node:crypto";
import { db } from "../../database/db.js";
import {
  quoteDriverCommissionV4303
} from "./aloNowDriverTariff.v4303.js";

export type OnlineCommissionEvidenceV4318 = {
  orderId:string;
  driverUserId:string;
  workspace:"AARAU"|"OLTEN";

  providerPaymentVerified:true;
  refundsChecked:true;
  finalHandoffVerified:true;

  paymentReference:string;
};

export async function bookOnlineCommissionV4318(
  evidence:OnlineCommissionEvidenceV4318,
  options?:{dryRun:true}
){

  const {
    orderId,
    driverUserId,
    workspace
  }=evidence;

  if(
    !/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/.test(orderId) ||
    !/^[1-9][0-9]{0,18}$/.test(driverUserId) ||
    !["AARAU","OLTEN"].includes(workspace) ||
    evidence.providerPaymentVerified!==true ||
    evidence.refundsChecked!==true ||
    evidence.finalHandoffVerified!==true ||
    !evidence.paymentReference?.trim() ||
    evidence.paymentReference.length>180
  ){
    throw new Error(
      "ONLINE_COMMISSION_EVIDENCE_REQUIRED"
    );
  }


  // ALO_NOW_V4328
  // Independent server-side verification.
  // Never rely only on caller-provided flags.

  // ALO_NOW_V4333
  const dryRun=options?.dryRun===true;

  const shopifyEvidence=
    await verifyCommissionEvidenceV4325(
      orderId
    );

  if(
    !shopifyEvidence.verified &&
    !(
      dryRun &&
      shopifyEvidence.completed &&
      shopifyEvidence.fullyDiscounted
    )
  ){

    throw new Error(
      "SHOPIFY_PAYMENT_EVIDENCE_REQUIRED"
    );

  }


  const client=await db.connect();

  try{

    await client.query("BEGIN");

    await client.query(
      "SET LOCAL lock_timeout='5s'"
    );

    await client.query(
      "SET LOCAL statement_timeout='15s'"
    );

    if(dryRun){

      const triggers=await client.query(`
        SELECT tgname
        FROM pg_trigger
        WHERE tgrelid=
          'public.alo_now_driver_finance_events'::regclass
          AND NOT tgisinternal
          AND tgenabled<>'D'
      `);

      if(triggers.rows.length!==0){

        throw new Error(
          "DRY_RUN_TRIGGER_REVIEW_REQUIRED"
        );

      }

    }

    await client.query(
      `SELECT pg_advisory_xact_lock(
        hashtextextended($1::text,0)
      )`,
      ["ALO-NOW-COMMISSION:"+orderId]
    );

    const delivery=await client.query(`
      SELECT
        d.shopify_order_id,
        d.assigned_driver_user_id::text
          AS driver_user_id,
        d.fulfillment_workspace,
        d.delivery_status,
        d.delivered_at,
        d.cancelled_at,
        d.age_requirement,
        d.age_verification_status
      FROM alo_now_deliveries d
      WHERE d.shopify_order_id=$1
      FOR UPDATE
    `,[orderId]);

    if(delivery.rows.length!==1){
      throw new Error("DELIVERY_NOT_UNIQUE");
    }

    const d=delivery.rows[0];

    if(
      d.driver_user_id!==driverUserId ||
      d.fulfillment_workspace!==workspace ||
      d.delivery_status!=="DELIVERED" ||
      !d.delivered_at ||
      d.cancelled_at!=null ||
      (
        d.age_requirement!=="NONE" &&
        d.age_verification_status!==
          "VERIFIED_AT_HANDOFF"
      )
    ){
      throw new Error("DELIVERY_NOT_VERIFIED");
    }

    const payment=await client.query(`
      SELECT
        p.phase,
        p.payment_method,
        r.workspace,
        r.driver_user_id::text AS request_driver,
        r.quote_status,
        r.status AS request_status,
        r.road_distance_km
      FROM alo_now_payment_states p
      JOIN alo_now_order_requests r
        ON r.id=p.request_id
      WHERE p.shopify_order_id=$1
      FOR UPDATE OF p,r
    `,[orderId]);

    if(payment.rows.length!==1){
      throw new Error("PAYMENT_BINDING_NOT_UNIQUE");
    }

    const p=payment.rows[0];

    if(
      p.phase!=="PAYMENT_CONFIRMED" ||
      p.payment_method!=="ONLINE" ||
      p.workspace!==workspace ||
      (
        p.request_driver!==driverUserId &&
        !(
          p.request_driver===null &&
          p.quote_status==="MANUAL_APPROVAL" &&
          p.request_status==="CONTACTED"
        )
      )
    ){
      throw new Error("PAYMENT_SCOPE_REVIEW");
    }

    const workflow=await client.query(`
      SELECT pack_status
      FROM order_fulfillment_workflow
      WHERE shopify_order_id=$1
      FOR UPDATE
    `,[orderId]);

    if(
      workflow.rows.length!==1 ||
      workflow.rows[0].pack_status!=="COMPLETED"
    ){
      throw new Error("WORKFLOW_NOT_COMPLETED");
    }

    const handoff=await client.query(`
      SELECT
        assigned_driver_user_id::text AS driver_id,
        handoff_state,
        settlement_state
      FROM alo_now_handoff_ledger
      WHERE shopify_order_id=$1
      FOR UPDATE
    `,[orderId]);

    // ALO_NOW_V4329
    // Current delivery workflow does not always
    // populate the legacy handoff ledger.

    if(handoff.rows.length===0){

      if(
        d.age_requirement!=="NONE" ||
        d.age_verification_status!=="NOT_REQUIRED" ||
        (
          shopifyEvidence.verified!==true &&
          !(
            dryRun &&
            shopifyEvidence.completed &&
            shopifyEvidence.fullyDiscounted
          )
        ) ||
        shopifyEvidence.fulfillmentStatus!=="FULFILLED"
      ){
        throw new Error(
          "HANDOFF_EVIDENCE_REQUIRED"
        );
      }

    }else{

      if(
        handoff.rows.length!==1 ||
        handoff.rows[0].driver_id!==driverUserId ||
        handoff.rows[0].handoff_state!=="FULL_HANDOFF" ||
        handoff.rows[0].settlement_state!=="COMPLETED"
      ){
        throw new Error(
          "HANDOFF_REVIEW_REQUIRED"
        );
      }

    }

    const reconciliations=await client.query(`
      SELECT COUNT(*)::int AS count
      FROM alo_now_payment_reconciliations
      WHERE shopify_order_id=$1
        AND (
          status<>'RESOLVED'
          OR resolved_at IS NULL
        )
    `,[orderId]);

    if(reconciliations.rows[0].count!==0){
      throw new Error("OPEN_PAYMENT_RECONCILIATION");
    }

    const km=Number(p.road_distance_km);

    if(!Number.isFinite(km)||km<=0){
      throw new Error("ROAD_DISTANCE_REQUIRED");
    }

    const tariff=quoteDriverCommissionV4303(
      Math.round(km*1000)
    );

    let amount=tariff.quotedCommissionRappen;

    let tariffVersion:string=tariff.tariffVersion;

    const quotes=await client.query(`
      SELECT
        status,
        driver_user_id,
        workspace,
        currency,
        tariff_version,
        quoted_commission_rappen
      FROM alo_now_driver_commission_quotes_v1860
      WHERE order_id=$1
      FOR UPDATE
    `,[orderId]);

    if(quotes.rows.length>1){
      throw new Error("COMMISSION_QUOTE_NOT_UNIQUE");
    }

    if(quotes.rows.length===1){

      const q=quotes.rows[0];
      const locked=Number(
        q.quoted_commission_rappen
      );

      if(
        q.status!=="LOCKED" ||
        q.driver_user_id!==driverUserId ||
        q.workspace!==workspace ||
        q.currency!=="CHF" ||
        !q.tariff_version ||
        !Number.isSafeInteger(locked) ||
        locked<=0 ||
        locked>900
      ){
        throw new Error("COMMISSION_QUOTE_REVIEW");
      }

      amount=locked;
      tariffVersion=q.tariff_version;

    }

    const existing=await client.query(`
      SELECT
        id,
        driver_user_id,
        workspace,
        currency,
        amount_rappen
      FROM alo_now_driver_finance_events
      WHERE order_id=$1
        AND event_type='COMMISSION_EARNED'
      FOR UPDATE
    `,[orderId]);

    if(existing.rows.length>0){

      const old=existing.rows[0];

      if(
        existing.rows.length!==1 ||
        old.driver_user_id!==driverUserId ||
        old.workspace!==workspace ||
        old.currency!=="CHF" ||
        Number(old.amount_rappen)!==amount
      ){
        throw new Error("COMMISSION_BOOKING_CONFLICT");
      }

      await client.query(
        dryRun?"ROLLBACK":"COMMIT"
      );

      return {
        ok:true,
        alreadyBooked:true,
        dryRun,
        persisted:true,
        commissionRappen:amount,
        payoutEnabled:false
      };

    }

    await client.query(`
      INSERT INTO alo_now_driver_finance_events
      (
        id,
        event_key,
        driver_user_id,
        workspace,
        cash_shift_id,
        order_id,
        event_type,
        amount_rappen,
        currency,
        source_reference,
        actor_user_id,
        reason
      )
      VALUES (
        $1,$2,$3,$4,NULL,$5,
        'COMMISSION_EARNED',
        $6,'CHF',$7,$3,$8
      )
    `,[
      randomUUID(),
      "ALO-COMMISSION:"+orderId,
      driverUserId,
      workspace,
      orderId,
      amount,
      evidence.paymentReference,
      "Online delivery commission "+tariffVersion
    ]);

    await client.query(
        dryRun?"ROLLBACK":"COMMIT"
      );

    return {
      ok:true,
      alreadyBooked:false,
      dryRun,
      persisted:!dryRun,
      commissionRappen:amount,
      payoutEnabled:false
    };

  }catch(error){

    await client.query("ROLLBACK").catch(()=>{});

    throw error;

  }finally{

    client.release();

  }

}
