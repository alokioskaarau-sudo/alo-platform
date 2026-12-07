import assert from "node:assert/strict";

import type {

  ShopifyRow,
  CoreRow

} from "./catalogAgent.adapter.js";

import type {
  CatalogMemory
} from "./catalogAgent.correction.js";

import {

  evaluateAssignment,
  buildAssignmentPlan,
  MAX_ASSIGNMENTS_PER_RUN

} from "./catalogAgent.assignment.js";

const product: ShopifyRow = {

  id: "gid://shopify/Product/123",

  title: "HATA RAMUNE STRAWBERRY 200ML",

  handle: "hata-ramune-test",

  vendor: "Hata",

  productType: "Soft drinks",

  status: "ACTIVE",

  totalInventory: 20,

  updatedAt: new Date().toISOString(),

  featuredImage: {

    url: "https://example.com/product.jpg"

  },

  age: {value: "NONE"},

  subcategory: null,

  publishedOnPublication: true,

  collections: {

    nodes: [{handle:"drinks"}],

    pageInfo: {hasNextPage:false}

  }

};

const core: CoreRow = {

  id: "core-123",

  shopify_product_id: "123",

  age_requirement: "NONE",

  age_requirement_reviewed_at:
    "2025-01-01T00:00:00Z"

};

function evaluate(
  p: ShopifyRow,
  rows: CoreRow[] = [core],
  memory: CatalogMemory[] = []
) {

  return evaluateAssignment(
    p,rows,memory
  );

}

const result = evaluate(product);

assert.equal(
  result.state,"ASSIGNMENT_CANDIDATE"
);

assert.equal(
  result.operation?.subcategory,"Softdrinks"
);

assert.equal(
  result.operation?.compareDigest,null
);

assert.equal(
  result.operation?.action,"CREATE_SUBCATEGORY"
);

console.log("NEW_PRODUCT_ASSIGNMENT_OK");

assert.equal(

  evaluate({

    ...product,
    subcategory:{value:"MANUAL"}

  }).state,

  "EXISTING_METAFIELD_PROTECTED"

);

assert.equal(

  evaluate({

    ...product,
    subcategory:{value:""}

  }).state,

  "EXISTING_METAFIELD_PROTECTED"

);

console.log("EXISTING_VALUES_PROTECTED");

const memory: CatalogMemory = {

  shopifyProductId:product.id,

  productTitle:product.title,

  assignedSubcategory:"Softdrinks",

  assignedCollection:"drinks",

  origin:"ALO_BRAIN",

  verificationState:"HISTORICAL_UNVERIFIED"

};

assert.equal(

  evaluate(product,[core],[memory]).state,

  "HISTORICAL_MEMORY_PROTECTED"

);

assert.equal(

  evaluate(
    product,[core],
    [{...memory,origin:"MANUAL"}]
  ).state,

  "HISTORICAL_MEMORY_PROTECTED"

);

console.log("MEMORY_DELETION_PROTECTION_OK");

for (const age of [

  null,
  {value:"AGE_16"},
  {value:"AGE_18"},
  {value:"INVALID"}

]) {

  assert.equal(

    evaluate({...product,age}).operation,

    null

  );

}

assert.equal(

  evaluate(
    product,
    [{...core,age_requirement:"AGE_18"}]
  ).operation,

  null

);

assert.equal(

  evaluate(
    product,
    [{...core,age_requirement_reviewed_at:null}]
  ).operation,

  null

);

assert.equal(

  evaluate(
    product,
    [{...core,age_requirement_reviewed_at:"INVALID"}]
  ).operation,

  null

);

console.log("AGE_BOUNDARIES_OK");

assert.equal(
  evaluate(product,[]).operation,
  null
);

assert.equal(
  evaluate(product,[core,core]).operation,
  null
);

console.log("CORE_IDENTITY_PROTECTION_OK");

assert.equal(

  evaluate({

    ...product,
    publishedOnPublication:false

  }).operation,

  null

);

assert.equal(

  evaluate({

    ...product,
    status:"DRAFT"

  }).operation,

  null

);

assert.equal(

  evaluate({

    ...product,
    featuredImage:null

  }).operation,

  null

);

console.log("PUBLICATION_AND_IMAGE_PROTECTION_OK");

assert.equal(

  evaluate({

    ...product,
    handle:"ohne-landessprache-sticker"

  }).operation,

  null

);

console.log("LABEL_PROTECTION_OK");

for (const title of [

  "ALO DRINK BOX S",
  "ALO SNACK BOX XL",
  "ENERGY DRINK",
  "CBD DRINK",
  "VAPE",
  "SNUS"

]) {

  assert.equal(

    evaluate({...product,title}).operation,

    null

  );

}

console.log("SPECIAL_PRODUCTS_PROTECTED");

assert.equal(

  evaluate({

    ...product,

    collections:{

      nodes:[],

      pageInfo:{hasNextPage:false}

    }

  }).state,

  "TARGET_COLLECTION_MISSING"

);

assert.equal(

  evaluate({

    ...product,

    collections:{

      nodes:[{handle:"drinks"}],

      pageInfo:{hasNextPage:true}

    }

  }).operation,

  null

);

console.log("COLLECTION_PROTECTION_OK");

const products = Array.from(

  {length:10},

  (_,i) => ({

    ...product,

    id:`gid://shopify/Product/${1000+i}`,

    totalInventory:i===0?0:20

  })

);

const rows = products.map(p => ({

  ...core,

  id:"core-"+p.id,

  shopify_product_id:p.id

}));

const plan = buildAssignmentPlan(
  products,rows,[]
);

assert.equal(plan.candidates,10);

assert.equal(

  plan.operations.length,

  MAX_ASSIGNMENTS_PER_RUN

);

assert.equal(plan.deferred,5);

assert.equal(plan.automaticWritesAllowed,0);

assert.ok(

  plan.operations.every(
    p=>p.inventory>0
  )

);

console.log("RUN_LIMIT_AND_STOCK_PRIORITY_OK");

assert.throws(

  ()=>buildAssignmentPlan(
    [product,product],
    [core],
    []
  ),

  /DUPLICATE_SHOPIFY_PRODUCT/

);

console.log("DUPLICATE_PRODUCT_PROTECTION_OK");

console.log("V4734B_ASSIGNMENT_TESTS_PASSED");
