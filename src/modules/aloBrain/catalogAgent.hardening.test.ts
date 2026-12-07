import assert from "node:assert/strict";

import {
  evaluateAssignment
} from "./catalogAgent.assignment.js";

import type {
  ShopifyRow,
  CoreRow
} from "./catalogAgent.adapter.js";

const product:ShopifyRow={
  id:"gid://shopify/Product/999999001",
  title:"HATA RAMUNE STRAWBERRY 200ML",
  handle:"neutral-hardening-test",
  vendor:"Hata",
  productType:"Softdrinks",
  status:"ACTIVE",
  totalInventory:20,
  onlineStoreUrl:"https://example.invalid/test",
  updatedAt:"2026-12-01T10:00:00Z",
  description:"",
  tags:[],
  featuredImage:{
    url:"https://example.invalid/image.png"
  },
  age:{value:"NONE"},
  subcategory:null,
  publishedOnPublication:true,
  collections:{
    nodes:[{handle:"drinks"}],
    pageInfo:{hasNextPage:false}
  }
};

const core:CoreRow={
  id:"999999001",
  shopify_product_id:"999999001",
  age_requirement:"NONE",
  age_requirement_reviewed_at:
    "2026-12-01T10:00:00Z"
};

const normal=evaluateAssignment(
  product,[core],[]
);

assert.ok(normal.operation);

console.log("PASS | REGULAR_ASSIGNMENT_PRESERVED");

const conflict=evaluateAssignment(
  {
    ...product,
    collections:{
      nodes:[
        {handle:"drinks"},
        {handle:"snacks-1"}
      ],
      pageInfo:{hasNextPage:false}
    }
  },
  [core],[]
);

assert.equal(conflict.operation,null);

assert.equal(
  conflict.state,
  "PRIMARY_COLLECTION_CONFLICT"
);

console.log("PASS | PRIMARY_CONFLICT_BLOCKED");

const duplicate=evaluateAssignment(
  product,
  [
    core,
    {
      ...core,
      id:"999999002",
      shopify_product_id:product.id
    }
  ],
  []
);

assert.equal(duplicate.operation,null);

assert.equal(
  duplicate.state,
  "CORE_LINK_NOT_UNIQUE"
);

console.log("PASS | NORMALIZED_DUPLICATE_BLOCKED");

for(const age of [
  "AGE_16",
  "AGE_18",
  null
]){

  const result=evaluateAssignment(
    {
      ...product,
      age:age===null?null:{value:age}
    },
    [core],[]
  );

  assert.equal(result.operation,null);

}

console.log("PASS | AGE_BOUNDARIES_PRESERVED");

console.log("V4739B_HARDENING_TESTS_PASSED");
