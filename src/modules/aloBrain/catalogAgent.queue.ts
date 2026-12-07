import { db } from "../../database/db.js";

import type {

  AssignmentOperation

} from "./catalogAgent.assignment.js";

import {

  QUEUE_VERSION,

  validateQueueBatch

} from "./catalogAgent.queuePolicy.js";

export async function maintainCatalogQueue(

  operations: AssignmentOperation[]

) {

  if (

    process.env.ALO_BRAIN_CATALOG_ENABLED !== "1"

    ||

    process.env.ALO_BRAIN_QUEUE_ENABLED !== "1"

  ) {

    return {

      enabled: false,

      inserted: 0,

      preserved: 0,

      recoveryRequired: 0,

      states: [],

      shopifyWrites: 0

    };

  }

  const batch = validateQueueBatch(operations);

  const client = await db.connect();

  let transaction = false;

  let destroy = false;

  try {

    await client.query("BEGIN");

    transaction = true;

    await client.query(

      "SET LOCAL lock_timeout = 5000"

    );

    await client.query(

      "SET LOCAL statement_timeout = 15000"

    );

    const lock = await client.query(`

      SELECT pg_try_advisory_xact_lock(

        4734, 902

      ) AS acquired

    `);

    if (lock.rows[0]?.acquired !== true) {

      throw Error("QUEUE_MAINTENANCE_LOCK_BUSY");

    }

    // Never retry ambiguous operations automatically.

    const recovery = await client.query<{

      id: string;

      operation_key: string;

      shopify_product_id: string;

    }>(`

      UPDATE alo_brain_catalog_queue

      SET

        state = 'RECOVERY_REQUIRED',

        last_error = 'EXPIRED_OR_MISSING_LEASE',

        worker_id = NULL,

        lease_expires_at = NULL,

        updated_at = NOW()

      WHERE state IN (

        'VALIDATING',

        'APPLYING'

      )

      AND (

        lease_expires_at IS NULL

        OR lease_expires_at <= NOW()

      )

      RETURNING

        id,

        operation_key,

        shopify_product_id

    `);

    for (const row of recovery.rows) {

      await client.query(`

        INSERT INTO alo_brain_catalog_events (

          event_key,

          shopify_product_id,

          event_type,

          source_version,

          after_state,

          reason

        )

        VALUES (

          $1,

          $2,

          'QUEUE_RECOVERY_REQUIRED',

          $3,

          $4::jsonb,

          'EXPIRED_OR_MISSING_LEASE'

        )

        ON CONFLICT (event_key) DO NOTHING

      `,[

        "QUEUE:RECOVERY:" + row.operation_key,

        row.shopify_product_id,

        QUEUE_VERSION,

        JSON.stringify({

          queueId: row.id,

          state: "RECOVERY_REQUIRED"

        })

      ]);

    }

    let inserted = 0;

    let preserved = 0;

    for (const op of batch) {

      // Preserve existing memory and all earlier
      // queue decisions, including cancelled ones.

      const result = await client.query(`

        INSERT INTO alo_brain_catalog_queue (

          operation_key,

          shopify_product_id,

          product_title,

          core_product_id,

          operation_type,

          target_collection,

          target_subcategory,

          expected_product_updated_at,

          expected_compare_digest,

          state,

          source_version,

          classification_reason,

          before_state

        )

        SELECT

          $1,

          $2,

          $3,

          $4,

          'CREATE_SUBCATEGORY',

          $5,

          $6,

          $7::timestamptz,

          NULL,

          'PENDING',

          $8,

          $9,

          $10::jsonb

        WHERE NOT EXISTS (

          SELECT 1

          FROM alo_brain_catalog_memory

          WHERE shopify_product_id = $2

             OR shopify_product_id = $11

        )

        AND NOT EXISTS (

          SELECT 1

          FROM alo_brain_catalog_queue

          WHERE shopify_product_id = $2

             OR shopify_product_id = $11

        )

        ON CONFLICT DO NOTHING

        RETURNING id

      `,[

        op.operationKey,

        op.id,

        op.title,

        op.coreId,

        op.collection,

        op.subcategory,

        op.expectedUpdatedAt,

        QUEUE_VERSION,

        op.reason,

        JSON.stringify({

          subcategory: null,

          source: "ASSIGNMENT_PLAN",

          requiresFreshValidation: true

        }),

        op.id.split("/").pop()

      ]);

      if (result.rowCount !== 1) {

        preserved++;

        continue;

      }

      inserted++;

      await client.query(`

        INSERT INTO alo_brain_catalog_events (

          event_key,

          shopify_product_id,

          event_type,

          source_version,

          before_state,

          after_state,

          reason

        )

        VALUES (

          $1,

          $2,

          'ASSIGNMENT_QUEUED',

          $3,

          $4::jsonb,

          $5::jsonb,

          $6

        )

      `,[

        "QUEUE:CREATED:" + op.operationKey,

        op.id,

        QUEUE_VERSION,

        JSON.stringify({

          subcategory: null

        }),

        JSON.stringify({

          state: "PENDING",

          collection: op.collection,

          subcategory: op.subcategory,

          operationKey: op.operationKey

        }),

        op.reason

      ]);

    }

    const states = await client.query(`

      SELECT

        state,

        COUNT(*)::integer AS count

      FROM alo_brain_catalog_queue

      GROUP BY state

      ORDER BY state

    `);

    await client.query("COMMIT");

    transaction = false;

    return {

      enabled: true,

      inserted,

      preserved,

      recoveryRequired: recovery.rowCount ?? 0,

      states: states.rows,

      shopifyWrites: 0

    };

  } catch (error) {

    if (transaction) {

      try {

        await client.query("ROLLBACK");

      } catch {

        destroy = true;

      }

    }

    throw error;

  } finally {

    client.release(destroy);

  }

}
