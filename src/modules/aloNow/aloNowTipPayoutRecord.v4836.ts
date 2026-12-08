// ALO_NOW_V4836N4_PAYOUT_RECORD

import {randomUUID} from "node:crypto";
import {db} from "../../database/db.js";
import {
  calculateTipPayoutBalanceV4836
} from "./aloNowTipPayout.v4836.js";

export function validateTipPayoutV4836(input:any){

  if(!input || typeof input!=="object"){
    throw new Error("INVALID_PAYOUT_INPUT");
  }

  const driverUserId=input.driverUserId;
  const amountRappen=input.amountRappen;
  const method=input.method;

  if(
    typeof driverUserId!=="string" ||
    !/^[1-9][0-9]{0,18}$/.test(driverUserId)
  ){
    throw new Error("INVALID_DRIVER_ID");
  }

  if(
    typeof amountRappen!=="number" ||
    !Number.isSafeInteger(amountRappen) ||
    amountRappen<1 ||
    amountRappen>1000000
  ){
    throw new Error("INVALID_PAYOUT_AMOUNT");
  }

  if(!["BANK","TWINT","CASH"].includes(method)){
    throw new Error("INVALID_PAYOUT_METHOD");
  }

  if(typeof input.externalReference!=="string"){
    throw new Error("INVALID_PAYOUT_REFERENCE");
  }

  const externalReference=
    input.externalReference.trim().toUpperCase();

  if(
    externalReference.length<6 ||
    externalReference.length>120 ||
    !/^[A-Z0-9._:/-]+$/.test(externalReference)
  ){
    throw new Error("INVALID_PAYOUT_REFERENCE");
  }

  if(input.confirmedTransferred!==true){
    throw new Error("TRANSFER_CONFIRMATION_REQUIRED");
  }

  return {
    driverUserId,
    amountRappen,
    method,
    externalReference
  };
}

export async function recordTipPayoutV4836(
  adminId:string,
  input:unknown
){

  if(
    process.env.ALO_NOW_TIP_PAYOUT_RECORD_ENABLED
      !=="true"
  ){
    throw new Error("TIP_PAYOUT_DISABLED");
  }

  const data=validateTipPayoutV4836(input);

  const client=await db.connect();

  let discard=false;

  try{

    await client.query("BEGIN");

    await client.query(
      "SET LOCAL lock_timeout = '5s'"
    );

    await client.query(
      "SET LOCAL statement_timeout = '15s'"
    );

    // Serialize manual payout recordings.
    await client.query(`
      SELECT pg_advisory_xact_lock(48364837)
    `);

    const admin=await client.query(`
      SELECT id
      FROM staff_users
      WHERE id::text=$1
        AND active=TRUE
        AND UPPER(role::text)='ADMIN'
      FOR UPDATE
    `,[adminId]);

    if(admin.rows.length!==1){
      throw new Error("ADMIN_REQUIRED");
    }

    const driver=await client.query(`
      SELECT id
      FROM staff_users
      WHERE id::text=$1
      FOR UPDATE
    `,[data.driverUserId]);

    if(driver.rows.length!==1){
      throw new Error("DRIVER_NOT_FOUND");
    }

    const existing=await client.query(`
      SELECT
        id::text,
        driver_user_id::text,
        amount_rappen,
        method
      FROM alo_now_tip_payouts_v4836
      WHERE external_reference=$1
    `,[data.externalReference]);

    if(existing.rows.length===1){

      const row=existing.rows[0];

      if(
        row.driver_user_id!==data.driverUserId ||
        Number(row.amount_rappen)!==data.amountRappen ||
        row.method!==data.method
      ){
        throw new Error("PAYOUT_REFERENCE_CONFLICT");
      }

      await client.query("COMMIT");

      return {
        ok:true,
        payoutId:row.id,
        reused:true,
        moneyTransferred:false
      };
    }

    // Prevent concurrent changes to existing
    // payment evidence during payout recording.

    await client.query(`
      SELECT request_id
      FROM alo_now_tip_payments_v4836
      WHERE driver_user_id::text=$1
      ORDER BY request_id
      FOR UPDATE
    `,[data.driverUserId]);

    const totals=await client.query(`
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
            OR payment_status IN (
              'RESERVED','CREATE_UNCERTAIN'
            )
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

      SELECT *
      FROM tips CROSS JOIN payouts
    `,[data.driverUserId]);

    if(totals.rows.length!==1){
      throw new Error("TIP_BALANCE_UNAVAILABLE");
    }

    const row=totals.rows[0];

    const balance=calculateTipPayoutBalanceV4836(
      row.gross,
      row.refunded,
      row.paid_out,
      row.review_required,
      row.stale_payment
    );

    if(balance.payoutBlocked){
      throw new Error("PAYOUT_REVIEW_REQUIRED");
    }

    if(data.amountRappen>balance.eligibleRappen){
      throw new Error("PAYOUT_EXCEEDS_BALANCE");
    }

    const payoutId=randomUUID();

    await client.query(`
      INSERT INTO alo_now_tip_payouts_v4836 (
        id,
        driver_user_id,
        recorded_by_user_id,
        amount_rappen,
        currency,
        method,
        external_reference,
        paid_at
      )
      VALUES (
        $1::uuid,
        $2::bigint,
        $3::bigint,
        $4,
        'CHF',
        $5,
        $6,
        NOW()
      )
    `,[
      payoutId,
      data.driverUserId,
      adminId,
      data.amountRappen,
      data.method,
      data.externalReference
    ]);

    await client.query("COMMIT");

    return {
      ok:true,
      payoutId,
      reused:false,
      amountRappen:data.amountRappen,
      remainingRappen:
        balance.balanceRappen-data.amountRappen,
      moneyTransferred:false
    };

  }catch(error){

    try{
      await client.query("ROLLBACK");
    }catch{
      discard=true;
    }

    throw error;

  }finally{

    client.release(discard);

  }
}
