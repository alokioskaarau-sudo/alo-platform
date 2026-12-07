import assert from "node:assert/strict";

import {
  evaluateCollectionPlan,
  buildCollectionIntelligencePlan
} from "./catalogAgent.collectionPlan.js";

import type {
  ShopifyRow,
  CoreRow
} from "./catalogAgent.adapter.js";

const product: ShopifyRow = {
  id:"gid://shopify/Product/999999001",
  title:"HATA RAMUNE STRAWBERRY 200ML",
  handle:"neutral-collection-test",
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
    nodes:[],
    pageInfo:{hasNextPage:false}
  }
};

const core: CoreRow = {
  id:"999999001",
  shopify_product_id:"999999001",
  age_requirement:"NONE",
  age_requirement_reviewed_at:
    "2026-12-01T10:00:00Z"
};

function blocked(
  name:string,
  p:ShopifyRow,
  rows:CoreRow[]=[core]
){
  const result=evaluateCollectionPlan(
    p,rows,[]
  );

  assert.equal(result.proposal,null,name);

  console.log(
    "PASS | "+name+" | "+result.state
  );
}

const before=JSON.stringify(product);

const candidate=evaluateCollectionPlan(
  product,[core],[]
);

assert.equal(
  candidate.state,
  "COLLECTION_PROPOSAL"
);

assert.ok(candidate.proposal);

assert.equal(
  candidate.proposal.collection,
  "drinks"
);

assert.equal(
  candidate.proposal.subcategory,
  "Softdrinks"
);

assert.deepEqual(
  candidate.proposal.actions,
  ["ADD_COLLECTION","CREATE_SUBCATEGORY"]
);

assert.equal(
  candidate.proposal.automaticWriteAllowed,
  false
);

assert.equal(
  candidate.proposal.requiresFreshValidation,
  true
);

assert.equal(
  JSON.stringify(product),
  before
);

console.log(
  "PASS | MISSING_COLLECTION_AND_SUBCATEGORY"
);

const existing=evaluateCollectionPlan(
  {
    ...product,
    subcategory:{value:"Softdrinks"}
  },
  [core],[]
);

assert.ok(existing.proposal);

assert.deepEqual(
  existing.proposal.actions,
  ["ADD_COLLECTION"]
);

console.log(
  "PASS | EXISTING_CORRECT_SUBCATEGORY_PRESERVED"
);

blocked(
  "MANUAL_SUBCATEGORY_PROTECTED",
  {
    ...product,
    subcategory:{value:"Cookies"}
  }
);

blocked(
  "EMPTY_EXISTING_METAFIELD_PROTECTED",
  {
    ...product,
    subcategory:{value:""}
  }
);

blocked(
  "EXISTING_COLLECTION_PROTECTED",
  {
    ...product,
    collections:{
      nodes:[{handle:"drinks"}],
      pageInfo:{hasNextPage:false}
    }
  }
);

blocked(
  "WRONG_PRIMARY_COLLECTION_REVIEW",
  {
    ...product,
    collections:{
      nodes:[{handle:"snacks-1"}],
      pageInfo:{hasNextPage:false}
    }
  }
);

blocked(
  "MULTIPLE_PRIMARY_COLLECTIONS_REVIEW",
  {
    ...product,
    collections:{
      nodes:[
        {handle:"drinks"},
        {handle:"snacks-1"}
      ],
      pageInfo:{hasNextPage:false}
    }
  }
);

blocked(
  "MISSING_AGE_CLASSIFICATION",
  {...product,age:null}
);

blocked(
  "SYNTHETIC_AGE_16_PROTECTED",
  {...product,age:{value:"AGE_16"}}
);

blocked(
  "SYNTHETIC_AGE_18_PROTECTED",
  {...product,age:{value:"AGE_18"}}
);

blocked(
  "MISSING_CORE_REVIEW",
  product,
  [{
    ...core,
    age_requirement_reviewed_at:null
  }]
);

blocked(
  "CORE_AGE_CONFLICT",
  product,
  [{
    ...core,
    age_requirement:"AGE_18"
  }]
);

blocked(
  "DUPLICATE_CORE_LINK",
  product,
  [core,{...core,id:"999999002"}]
);

blocked(
  "NO_CORE_LINK",
  product,[]
);

blocked(
  "MISSING_IMAGE",
  {...product,featuredImage:null}
);

blocked(
  "INACTIVE_PRODUCT",
  {...product,status:"DRAFT"}
);

blocked(
  "UNPUBLISHED_PRODUCT",
  {
    ...product,
    publishedOnPublication:false
  }
);

blocked(
  "INCOMPLETE_COLLECTIONS",
  {
    ...product,
    collections:{
      nodes:[],
      pageInfo:{hasNextPage:true}
    }
  }
);

blocked(
  "LABEL_REVIEW_REQUIRED",
  {
    ...product,
    description:"Ohne Landessprache"
  }
);

blocked(
  "SPECIAL_PRODUCT_REVIEW",
  {
    ...product,
    title:"ALO DRINK BOX S"
  }
);

blocked(
  "INVALID_TIMESTAMP",
  {
    ...product,
    updatedAt:"invalid"
  }
);

const plan=buildCollectionIntelligencePlan(
  [product],[core],[]
);

assert.equal(plan.total,1);
assert.equal(plan.proposals.length,1);
assert.equal(plan.shopifyWrites,0);
assert.equal(plan.automaticWritesAllowed,0);

console.log("PASS | READ_ONLY_PLAN");

assert.throws(
  ()=>buildCollectionIntelligencePlan(
    [product,product],[core],[]
  ),
  /DUPLICATE_PRODUCT_IDENTITY/
);

console.log("PASS | DUPLICATE_PRODUCT_BLOCKED");

console.log(
  "V4738B_COLLECTION_TESTS_PASSED"
);
