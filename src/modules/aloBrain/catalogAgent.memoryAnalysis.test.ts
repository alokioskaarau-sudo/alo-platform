import assert from "node:assert/strict";

import {

  analyzeCatalogMemory

} from "./catalogAgent.memoryAnalysis.js";

import type {

  ShopifyRow,

  CoreRow

} from "./catalogAgent.adapter.js";

import type {

  CatalogMemory

} from "./catalogAgent.correction.js";

const id="gid://shopify/Product/123";

const product:ShopifyRow={

  id,

  title:"LUCKY CHARMS MARSHMALLOW TREATS BAR USA 24G",

  handle:"lucky-charms-test",

  vendor:"Lucky Charms",

  productType:"RIEGEL",

  status:"ACTIVE",

  totalInventory:10,

  updatedAt:"2026-12-07T12:00:00Z",

  featuredImage:{
    url:"https://example.com/product.jpg"
  },

  age:{value:"NONE"},

  subcategory:{value:"Candy"},

  publishedOnPublication:true,

  collections:{

    nodes:[

      {handle:"sweets-candys"},

      {handle:"alo-builder-riegel"}

    ],

    pageInfo:{hasNextPage:false}

  }

};

const core:CoreRow={

  id:"core-test",

  shopify_product_id:"123",

  age_requirement:"NONE",

  age_requirement_reviewed_at:
    "2026-12-07T10:00:00Z"

};

const memory:CatalogMemory={

  shopifyProductId:id,

  productTitle:product.title,

  assignedSubcategory:"Candy",

  assignedCollection:"sweets-candys",

  origin:"ALO_BRAIN",

  verificationState:"HISTORICAL_UNVERIFIED"

};

const report=analyzeCatalogMemory(

  [product],[core],[memory]

);

assert.equal(report.memoryRows,1);

assert.equal(report.corrections.length,1);

assert.equal(

  report.corrections[0].proposed?.subcategory,

  "Riegel"

);

assert.equal(

  report.automaticWritesAllowed,0

);

console.log("MEMORY_CORRECTION_OK");

assert.equal(

  analyzeCatalogMemory(

    [product],[core],

    [{...memory,origin:"MANUAL"}]

  ).corrections.length,

  0

);

console.log("MANUAL_VALUES_PROTECTED");

assert.equal(

  analyzeCatalogMemory(

    [{...product,subcategory:{value:"Manual"}}],

    [core],[memory]

  ).corrections.length,

  0

);

console.log("EXTERNAL_CHANGES_PROTECTED");

assert.equal(

  analyzeCatalogMemory(

    [product],[core,core],[memory]

  ).corrections.length,

  0

);

console.log("DUPLICATE_CORE_LINK_BLOCKED");

assert.equal(

  analyzeCatalogMemory(

    [product],

    [{...core,age_requirement_reviewed_at:null}],

    [memory]

  ).corrections.length,

  0

);

console.log("MISSING_AGE_REVIEW_BLOCKED");

assert.equal(

  analyzeCatalogMemory(

    [{...product,handle:"ohne-landessprache-sticker"}],

    [core],[memory]

  ).corrections.length,

  0

);

console.log("LABEL_REVIEW_BLOCKED");

const boxes=[

  "ALO SNACK BOX S",

  "ALO SNACK BOX M",

  "ALO SNACK BOX XL",

  "ALO DRINK BOX S",

  "ALO DRINK BOX M",

  "ALO DRINK BOX XL",

  "ALO MIX BOX S",

  "AIRHEADS WHITE MYSTERY",

  "KITKAT MYSTERY"

].map((title,i)=>({

  ...product,

  id:`gid://shopify/Product/${900+i}`,

  title

}));

const mystery=analyzeCatalogMemory(

  boxes,[],[]

).mystery;

assert.equal(mystery.length,7);

assert.ok(

  mystery.every(p=>

    p.automaticWriteAllowed===false

    && p.issues.includes(
      "BOX_CONTENT_REVIEW_REQUIRED"
    )

  )

);

console.log("MYSTERY_IDENTITY_TEST_OK");

console.log("V4733D_MEMORY_TESTS_PASSED");
