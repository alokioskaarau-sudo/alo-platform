import assert from "node:assert/strict";

import type {

  AssignmentOperation

} from "./catalogAgent.assignment.js";

import {

  operationKey,

  validateQueueBatch,

  canTransition

} from "./catalogAgent.queuePolicy.js";

const operation: AssignmentOperation = {

  id: "gid://shopify/Product/123",

  title: "SYNTHETIC RAMUNE TEST",

  coreId: "synthetic-core",

  expectedUpdatedAt:
    "2026-12-07T12:00:00Z",

  expectedSubcategory: null,

  collection: "drinks",

  subcategory: "Softdrinks",

  inventory: 10,

  reason: "BEVERAGE_IDENTITY_PRIORITY",

  action: "CREATE_SUBCATEGORY",

  requiresFreshValidation: true,

  compareDigest: null

};

assert.equal(

  operationKey(operation),

  operationKey({...operation})

);

assert.notEqual(

  operationKey(operation),

  operationKey({

    ...operation,

    subcategory: "Limonaden"

  })

);

console.log("DETERMINISTIC_OPERATION_KEY_OK");

assert.equal(

  validateQueueBatch([operation]).length,

  1

);

assert.equal(

  validateQueueBatch([]).length,

  0

);

console.log("QUEUE_BATCH_VALIDATION_OK");

assert.throws(

  () => validateQueueBatch([

    {

      ...operation,

      compareDigest: "existing-digest"

    } as unknown as AssignmentOperation

  ]),

  /UNSAFE_QUEUE_OPERATION/

);

assert.throws(

  () => validateQueueBatch([

    {

      ...operation,

      expectedSubcategory: "MANUAL"

    } as unknown as AssignmentOperation

  ]),

  /UNSAFE_QUEUE_OPERATION/

);

console.log("CREATE_ONLY_PROTECTION_OK");

assert.throws(

  () => validateQueueBatch([

    operation,

    operation

  ]),

  /DUPLICATE_QUEUE_PRODUCT/

);

console.log("DUPLICATE_PRODUCT_PROTECTED");

assert.throws(

  () => validateQueueBatch(

    Array.from({length:6},(_,i)=>({

      ...operation,

      id:`gid://shopify/Product/${1000+i}`

    }))

  ),

  /QUEUE_BATCH_LIMIT_EXCEEDED/

);

console.log("BATCH_LIMIT_PROTECTED");

assert.equal(

  canTransition("PENDING","VALIDATING"),

  true

);

assert.equal(

  canTransition("VALIDATING","APPLYING"),

  true

);

assert.equal(

  canTransition("APPLYING","VERIFIED"),

  true

);

assert.equal(

  canTransition("PENDING","VERIFIED"),

  false

);

assert.equal(

  canTransition("APPLYING","PENDING"),

  false

);

assert.equal(

  canTransition("RECOVERY_REQUIRED","APPLYING"),

  false

);

assert.equal(

  canTransition("VERIFIED","PENDING"),

  false

);

console.log("QUEUE_TRANSITION_POLICY_OK");

console.log("V4734E_QUEUE_TESTS_PASSED");
