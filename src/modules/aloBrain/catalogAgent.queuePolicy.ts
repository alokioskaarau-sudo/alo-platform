import { createHash } from "node:crypto";

import {

  MAX_ASSIGNMENTS_PER_RUN,

  type AssignmentOperation

} from "./catalogAgent.assignment.js";

export const QUEUE_VERSION = "V4734E";

export type QueueState =

  | "PENDING"
  | "VALIDATING"
  | "APPLYING"
  | "VERIFIED"
  | "BLOCKED"
  | "RECOVERY_REQUIRED"
  | "CANCELLED";

const transitions:
Record<QueueState, readonly QueueState[]> = {

  PENDING: [
    "VALIDATING",
    "BLOCKED",
    "CANCELLED"
  ],

  VALIDATING: [
    "APPLYING",
    "BLOCKED",
    "RECOVERY_REQUIRED"
  ],

  APPLYING: [
    "VERIFIED",
    "RECOVERY_REQUIRED"
  ],

  VERIFIED: [],

  BLOCKED: [],

  RECOVERY_REQUIRED: [],

  CANCELLED: []

};

export function canTransition(

  from: QueueState,

  to: QueueState

): boolean {

  return transitions[from]?.includes(to) ?? false;

}

export function operationKey(
  op: AssignmentOperation
): string {

  const identity = JSON.stringify([

    op.id,

    op.coreId,

    new Date(op.expectedUpdatedAt).toISOString(),

    op.collection,

    op.subcategory,

    op.action

  ]);

  return "CREATE_SUBCATEGORY:" +

    createHash("sha256")

      .update(identity)

      .digest("hex");

}

export function validateQueueBatch(
  operations: AssignmentOperation[]
) {

  if (

    operations.length >

    MAX_ASSIGNMENTS_PER_RUN

  ) {

    throw Error("QUEUE_BATCH_LIMIT_EXCEEDED");

  }

  const seen = new Set<string>();

  for (const op of operations) {

    if (

      op.action !== "CREATE_SUBCATEGORY"

      || op.expectedSubcategory !== null

      || op.compareDigest !== null

      || op.requiresFreshValidation !== true

    ) {

      throw Error("UNSAFE_QUEUE_OPERATION");

    }

    if (

      !/^gid:\/\/shopify\/Product\/\d+$/
        .test(op.id)

      || !op.coreId

      || !op.title?.trim()

      || !op.subcategory?.trim()

      || !Number.isFinite(
        Date.parse(op.expectedUpdatedAt)
      )

    ) {

      throw Error("INVALID_QUEUE_IDENTITY");

    }

    if (seen.has(op.id)) {

      throw Error("DUPLICATE_QUEUE_PRODUCT");

    }

    seen.add(op.id);

  }

  return operations.map(op => ({

    ...op,

    operationKey: operationKey(op)

  }));

}
