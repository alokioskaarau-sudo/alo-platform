import type {
  AssignmentOperation
} from "./catalogAgent.assignment.js";

import {
  operationKey,
  validateQueueBatch
} from "./catalogAgent.queuePolicy.js";

export const EXECUTOR_VERSION = "V4734F";

export type ExecutionJob = {

  queueId: string;

  operationKey: string;

  operation: AssignmentOperation;

};

export type WriteEvidence = {

  value: string;

  compareDigest: string;

  updatedAt: string;

};

export type ExecutorDependencies = {

  enabled: () => boolean;

  assertLockHeld: () => Promise<void>;

  claim: (job: ExecutionJob) => Promise<boolean>;

  revalidate: (
    job: ExecutionJob
  ) => Promise<AssignmentOperation | null>;

  beginIntent: (
    job: ExecutionJob
  ) => Promise<void>;

  createMetafield: (
    job: ExecutionJob
  ) => Promise<WriteEvidence>;

  readMetafield: (
    job: ExecutionJob
  ) => Promise<WriteEvidence | null>;

  finalize: (
    job: ExecutionJob,
    evidence: WriteEvidence
  ) => Promise<void>;

  block: (
    job: ExecutionJob,
    reason: string
  ) => Promise<void>;

  recovery: (
    job: ExecutionJob,
    reason: string
  ) => Promise<void>;

};

export function executorEnabled(): boolean {

  return [

    "ALO_BRAIN_CATALOG_ENABLED",

    "ALO_BRAIN_QUEUE_ENABLED",

    "ALO_BRAIN_EXECUTOR_ENABLED"

  ].every(key=>process.env[key]==="1");

}

export function createMetafieldInput(
  operation: AssignmentOperation
) {

  validateQueueBatch([operation]);

  return {

    ownerId: operation.id,

    namespace: "alo",

    key: "now_subcategory",

    type: "single_line_text_field",

    value: operation.subcategory,

    // Create only: an existing value must
    // cause the mutation to fail.

    compareDigest: null

  };

}

function sameOperation(

  original: AssignmentOperation,

  current: AssignmentOperation

): boolean {

  return (

    operationKey(original) === operationKey(current)

    && original.title === current.title

    && original.reason === current.reason

    && current.expectedSubcategory === null

    && current.compareDigest === null

    && current.requiresFreshValidation === true

  );

}

export async function executeAssignment(

  job: ExecutionJob,

  deps: ExecutorDependencies

) {

  let claimed = false;

  let intentStarted = false;

  const result = (

    state: string,

    reason: string | null = null

  ) => ({

    queueId: job.queueId,

    productId: job.operation.id,

    state,

    reason

  });

  if (!deps.enabled()) {

    return result("DISABLED");

  }

  validateQueueBatch([job.operation]);

  if (

    !job.queueId

    || job.operationKey !==

      operationKey(job.operation)

  ) {

    throw Error("EXECUTOR_JOB_IDENTITY_MISMATCH");

  }

  try {

    await deps.assertLockHeld();

    claimed = await deps.claim(job);

    if (!claimed) {

      return result("CLAIM_SKIPPED");

    }

    const current = await deps.revalidate(job);

    if (

      !current

      || !sameOperation(job.operation,current)

    ) {

      await deps.block(
        job,"LIVE_VALIDATION_CHANGED"
      );

      return result(
        "BLOCKED",
        "LIVE_VALIDATION_CHANGED"
      );

    }

    if (!deps.enabled()) {

      await deps.block(
        job,"EXECUTOR_DISABLED"
      );

      return result(
        "BLOCKED",
        "EXECUTOR_DISABLED"
      );

    }

    await deps.assertLockHeld();

    // Once intent persistence is attempted,
    // all ambiguous errors require recovery.

    intentStarted = true;

    await deps.beginIntent(job);

    await deps.assertLockHeld();

    if (!deps.enabled()) {

      throw Error("EXECUTOR_DISABLED_AFTER_INTENT");

    }

    // Never retry an uncertain external write.

    const written = await deps.createMetafield(job);

    if (

      written.value !== job.operation.subcategory

      || !written.compareDigest

      || !Number.isFinite(
        Date.parse(written.updatedAt)
      )

    ) {

      throw Error("INVALID_MUTATION_EVIDENCE");

    }

    await deps.assertLockHeld();

    const verified = await deps.readMetafield(job);

    if (

      !verified

      || verified.value !== written.value

      || verified.compareDigest !== written.compareDigest

      || verified.updatedAt !== written.updatedAt

    ) {

      throw Error("LIVE_VERIFICATION_MISMATCH");

    }

    await deps.assertLockHeld();

    await deps.finalize(job,verified);

    return result("VERIFIED");

  } catch (error) {

    const reason = error instanceof Error

      ? error.message

      : "EXECUTOR_UNKNOWN_ERROR";

    if (claimed) {

      try {

        await deps.assertLockHeld();

        if (intentStarted) {

          await deps.recovery(job,reason);

        } else {

          await deps.block(job,reason);

        }

      } catch {

        // Leave the durable queue state intact.
        // Lease recovery will handle it later.

        return result(
          "RECOVERY_PENDING",
          reason
        );

      }

    }

    return result(

      intentStarted

        ? "RECOVERY_REQUIRED"

        : "FAILED",

      reason

    );

  }

}
