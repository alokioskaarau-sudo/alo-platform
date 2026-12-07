import assert from "node:assert/strict";

import {
  operationKey
} from "./catalogAgent.queuePolicy.js";

import type {
  AssignmentOperation
} from "./catalogAgent.assignment.js";

const operation: AssignmentOperation = {
  id:"gid://shopify/Product/123",
  title:"SYNTHETIC RAMUNE",
  coreId:"synthetic-core",
  expectedUpdatedAt:"2026-12-07T12:00:00Z",
  expectedSubcategory:null,
  collection:"drinks",
  subcategory:"Softdrinks",
  inventory:10,
  reason:"BEVERAGE_IDENTITY_PRIORITY",
  action:"CREATE_SUBCATEGORY",
  requiresFreshValidation:true,
  compareDigest:null
};

assert.equal(
  operationKey(operation),
  operationKey({
    ...operation,
    expectedUpdatedAt:"2026-12-07T12:00:00.000Z"
  })
);

assert.equal(
  operationKey(operation),
  operationKey({
    ...operation,
    expectedUpdatedAt:"2026-12-07T13:00:00+01:00"
  })
);

assert.notEqual(
  operationKey(operation),
  operationKey({
    ...operation,
    expectedUpdatedAt:"2026-12-07T12:00:00.123Z"
  })
);

assert.throws(
  ()=>operationKey({
    ...operation,
    expectedUpdatedAt:"INVALID"
  })
);

console.log("TIMESTAMP_NORMALIZATION_TESTS_OK");
