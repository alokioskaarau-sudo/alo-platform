import { db } from "../../database/db.js";
import type { PoolClient } from "pg";

import { randomUUID } from "node:crypto";

import type {
  AssignmentOperation
} from "./catalogAgent.assignment.js";

import {

  operationKey,

  validateQueueBatch

} from "./catalogAgent.queuePolicy.js";

import type {

  ExecutionJob,

  WriteEvidence

} from "./catalogAgent.executor.js";

export const EXECUTION_DB_VERSION = "V4734G";

export type OwnedJob = ExecutionJob & {

  workerId: string;

};

type QueueRow = {

  id: string;

  operation_key: string;

  shopify_product_id: string;

  product_title: string;

  core_product_id: string;

  target_collection: string;

  target_subcategory: string;

  expected_product_updated_at: string;

  expected_compare_digest: string | null;

  classification_reason: string;

  operation_type: string;

};

export function queueRowToJob(
  row: QueueRow
): OwnedJob {

  if (
    row.operation_type !== "CREATE_SUBCATEGORY"
    || row.expected_compare_digest !== null
  ) {

    throw Error("UNSUPPORTED_QUEUE_OPERATION");

  }

  const operation: AssignmentOperation = {

    id: row.shopify_product_id,

    title: row.product_title,

    coreId: row.core_product_id,

    expectedUpdatedAt:
      new Date(row.expected_product_updated_at).toISOString(),

    expectedSubcategory: null,

    collection: row.target_collection,

    subcategory: row.target_subcategory,

    inventory: 0,

    reason: row.classification_reason,

    action: "CREATE_SUBCATEGORY",

    requiresFreshValidation: true,

    compareDigest: null

  };

  validateQueueBatch([operation]);

  if (

    operationKey(operation) !== row.operation_key

  ) {

    throw Error("QUEUE_OPERATION_KEY_MISMATCH");

  }

  return {

    queueId: row.id,

    operationKey: row.operation_key,

    operation,

    workerId: randomUUID()

  };

}

export async function readPendingJobs():
Promise<OwnedJob[]> {

  const result = await db.query<QueueRow>(`

    SELECT

      id::text,

      operation_key,

      shopify_product_id,

      product_title,

      core_product_id,

      target_collection,

      target_subcategory,

      to_char(

        expected_product_updated_at
          AT TIME ZONE 'UTC',

        'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'

      ) AS expected_product_updated_at,

      expected_compare_digest,

      classification_reason,

      operation_type

    FROM alo_brain_catalog_queue

    WHERE state='PENDING'

    ORDER BY created_at,id

    LIMIT 5

  `);

  return result.rows.map(queueRowToJob);

}

export function createQueueExecution(
  job: OwnedJob,

  assertHeld: () => Promise<void>
) {

  const args = [

    job.queueId,

    job.workerId,

    job.operationKey

  ];

  async function transaction<T>(

    run: (
      client: PoolClient
    ) => Promise<T>

  ): Promise<T> {

    await assertHeld();

    const client = await db.connect();

    let failed = false;

    try {

      await client.query("BEGIN");

      await client.query(
        "SET LOCAL lock_timeout = 5000"
      );

      await client.query(
        "SET LOCAL statement_timeout = 15000"
      );

      const result = await run(client);

      await assertHeld();

      await client.query("COMMIT");

      return result;

    } catch(error) {

      try {

        await client.query("ROLLBACK");

      } catch {

        failed = true;

      }

      throw error;

    } finally {

      client.release(failed);

    }

  }

  async function claim(): Promise<boolean> {

    return transaction(async client => {

      const result = await client.query(`

        UPDATE alo_brain_catalog_queue

        SET

          state='VALIDATING',

          worker_id=$2,

          attempts=attempts+1,

          lease_expires_at=
            NOW()+INTERVAL '5 minutes',

          updated_at=NOW()

        WHERE id=$1::bigint

        AND operation_key=$3

        AND state='PENDING'

        AND attempts=0

        RETURNING id

      `,args);

      return result.rowCount===1;

    });

  }

  async function beginIntent(): Promise<void> {

    await transaction(async client => {

      const result = await client.query(`

        UPDATE alo_brain_catalog_queue

        SET

          state='APPLYING',

          started_at=NOW(),

          updated_at=NOW(),

          lease_expires_at=
            NOW()+INTERVAL '5 minutes'

        WHERE id=$1::bigint

        AND worker_id=$2

        AND operation_key=$3

        AND state='VALIDATING'

        AND lease_expires_at>NOW()

        RETURNING id

      `,args);

      if(result.rowCount!==1){

        throw Error("QUEUE_INTENT_NOT_ACQUIRED");

      }

      await client.query(`

        INSERT INTO alo_brain_catalog_events(

          event_key,

          shopify_product_id,

          event_type,

          source_version,

          before_state,

          after_state,

          reason

        )

        VALUES(

          $1,$2,

          'ASSIGNMENT_INTENT',

          $3,

          $4::jsonb,

          $5::jsonb,

          'CREATE_ONLY'

        )

      `,[

        "QUEUE:INTENT:"+job.operationKey,

        job.operation.id,

        EXECUTION_DB_VERSION,

        JSON.stringify({

          subcategory:null,

          workerId:job.workerId

        }),

        JSON.stringify({

          subcategory:
            job.operation.subcategory,

          collection:
            job.operation.collection

        })

      ]);

    });

  }

  async function assertApplying(): Promise<void> {

    await assertHeld();

    const result=await db.query(`

      SELECT id

      FROM alo_brain_catalog_queue

      WHERE id=$1::bigint

      AND worker_id=$2

      AND operation_key=$3

      AND state='APPLYING'

      AND lease_expires_at>NOW()

    `,args);

    if(result.rowCount!==1){

      throw Error("QUEUE_LEASE_NOT_HELD");

    }

    await assertHeld();

  }

  async function finalize(
    evidence: WriteEvidence
  ): Promise<void> {

    if (

      evidence.value!==job.operation.subcategory

      || !evidence.compareDigest

      || !Number.isFinite(
        Date.parse(evidence.updatedAt)
      )

    ){

      throw Error("FINALIZATION_EVIDENCE_INVALID");

    }

    await transaction(async client=>{

      const result=await client.query(`

        UPDATE alo_brain_catalog_queue

        SET

          state='VERIFIED',

          verified_at=NOW(),

          updated_at=NOW(),

          lease_expires_at=NULL,

          worker_id=NULL,

          last_error=NULL,

          after_state=$4::jsonb

        WHERE id=$1::bigint

        AND worker_id=$2

        AND operation_key=$3

        AND state='APPLYING'

        AND lease_expires_at>NOW()

        RETURNING id

      `,[

        ...args,

        JSON.stringify(evidence)

      ]);

      if(result.rowCount!==1){

        throw Error("QUEUE_FINALIZATION_NOT_OWNED");

      }

      const memory=await client.query(`

        INSERT INTO alo_brain_catalog_memory(

          shopify_product_id,

          product_title,

          assigned_subcategory,

          assigned_collection,

          origin,

          source_version,

          assigned_at,

          verification_state,

          last_verified_at,

          last_compare_digest

        )

        SELECT

          $1,$2,$3,$4,

          'ALO_BRAIN',

          $5,

          NOW(),

          'AUTOMATIC_CREATE_VERIFIED',

          NOW(),

          $6

        WHERE NOT EXISTS(

          SELECT 1

          FROM alo_brain_catalog_memory

          WHERE shopify_product_id=$1

          OR shopify_product_id=$7

        )

        ON CONFLICT DO NOTHING

        RETURNING shopify_product_id

      `,[

        job.operation.id,

        job.operation.title,

        job.operation.subcategory,

        job.operation.collection,

        EXECUTION_DB_VERSION,

        evidence.compareDigest,

        job.operation.id.split("/").pop()

      ]);

      if(memory.rowCount!==1){

        throw Error("EXISTING_MEMORY_PROTECTED");

      }

      await client.query(`

        INSERT INTO alo_brain_catalog_events(

          event_key,

          shopify_product_id,

          event_type,

          source_version,

          before_state,

          after_state,

          reason

        )

        VALUES(

          $1,$2,

          'ASSIGNMENT_VERIFIED',

          $3,

          $4::jsonb,

          $5::jsonb,

          'CREATE_ONLY_CAS'

        )

      `,[

        "QUEUE:VERIFIED:"+job.operationKey,

        job.operation.id,

        EXECUTION_DB_VERSION,

        JSON.stringify({

          subcategory:null

        }),

        JSON.stringify(evidence)

      ]);

    });

  }

  async function stop(

    state: "BLOCKED" | "RECOVERY_REQUIRED",

    reason: string

  ): Promise<void> {

    await transaction(async client=>{

      const result=await client.query(`

        UPDATE alo_brain_catalog_queue

        SET

          state=$4,

          last_error=$5,

          worker_id=NULL,

          lease_expires_at=NULL,

          updated_at=NOW()

        WHERE id=$1::bigint

        AND worker_id=$2

        AND operation_key=$3

        AND lease_expires_at>NOW()

        AND (

          (

            $4='BLOCKED'

            AND state='VALIDATING'

          )

          OR

          (

            $4='RECOVERY_REQUIRED'

            AND state IN (
              'VALIDATING','APPLYING'
            )

          )

        )

        RETURNING id

      `,[

        ...args,

        state,

        reason.slice(0,500)

      ]);

      if(result.rowCount!==1){

        throw Error("QUEUE_STOP_NOT_OWNED");

      }

      await client.query(`

        INSERT INTO alo_brain_catalog_events(

          event_key,

          shopify_product_id,

          event_type,

          source_version,

          after_state,

          reason

        )

        VALUES(

          $1,$2,$3,$4,$5::jsonb,$6

        )

      `,[

        "QUEUE:"+state+":"+job.operationKey,

        job.operation.id,

        "ASSIGNMENT_"+state,

        EXECUTION_DB_VERSION,

        JSON.stringify({state}),

        reason.slice(0,500)

      ]);

    });

  }

  return {

    claim,

    beginIntent,

    assertApplying,

    finalize,

    block:(reason:string)=>

      stop("BLOCKED",reason),

    recovery:(reason:string)=>

      stop("RECOVERY_REQUIRED",reason)

  };

}
