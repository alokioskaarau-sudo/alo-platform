import assert from "node:assert/strict";

import {
  operationKey
} from "./catalogAgent.queuePolicy.js";

import type {
  AssignmentOperation
} from "./catalogAgent.assignment.js";

const op:AssignmentOperation={

  id:"gid://shopify/Product/123",

  title:"SYNTHETIC RAMUNE",

  coreId:"synthetic",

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

  operationKey(op),

  operationKey({...op,inventory:0})

);

assert.notEqual(

  operationKey(op),

  operationKey({

    ...op,

    coreId:"different-core"

  })

);

assert.notEqual(

  operationKey(op),

  operationKey({

    ...op,

    expectedUpdatedAt:
      "2026-12-07T12:01:00Z"

  })

);

assert.notEqual(

  operationKey(op),

  operationKey({

    ...op,

    collection:"snacks-1"

  })

);

console.log("QUEUE_IDENTITY_CONTRACT_OK");

console.log("V4734G_CONTRACT_TESTS_PASSED");
