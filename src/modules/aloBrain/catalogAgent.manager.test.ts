import assert from "node:assert/strict";

import {
  buildCategoryPlan
} from "./catalogAgent.manager.js";

import type {
  ShopifyRow,
  CoreRow
} from "./catalogAgent.adapter.js";

const p:ShopifyRow={

  id:"gid://shopify/Product/1",

  title:"MARS COOKIES CHOCOLATE",

  handle:"mars-cookies",

  vendor:"Mars",

  productType:"Cookies",

  status:"ACTIVE",

  totalInventory:10,

  updatedAt:"2026-12-07T10:00:00Z",

  featuredImage:{url:"test"},

  age:{value:"NONE"},

  publishedOnPublication:true,

  collections:{
    nodes:[],
    pageInfo:{hasNextPage:false}
  }

};

const core:CoreRow={

  id:"1",

  shopify_product_id:p.id,

  age_requirement:"NONE",

  age_requirement_reviewed_at:
    "2026-12-06T10:00:00Z"

};

const plan=buildCategoryPlan([p],[core]);

assert.equal(plan.operations.length,1);

assert.equal(
  plan.operations[0].subcategory,
  "Cookies"
);

assert.equal(
  plan.operations[0].collection,
  "snacks-1"
);

assert.equal(
  plan.operations[0].actions.length,
  2
);

assert.equal(
  buildCategoryPlan(
    [{...p,age:null}],[core]
  ).operations.length,
  0
);

assert.equal(
  buildCategoryPlan(
    [{...p,age:{value:"AGE_18"}}],[core]
  ).operations.length,
  0
);

assert.equal(
  buildCategoryPlan(
    [p],
    [{...core,age_requirement_reviewed_at:null}]
  ).operations.length,
  0
);

assert.equal(
  buildCategoryPlan(
    [{...p,publishedOnPublication:false}],
    [core]
  ).operations.length,
  0
);

assert.equal(
  buildCategoryPlan(
    [{...p,status:"ARCHIVED"}],[core]
  ).operations.length,
  0
);

assert.equal(
  buildCategoryPlan(
    [{...p,title:"ALO SNACK BOX M"}],[core]
  ).operations.length,
  0
);

assert.equal(
  buildCategoryPlan(
    [p],[core,core]
  ).operations.length,
  0
);

assert.equal(
  buildCategoryPlan(
    [p],[]
  ).operations.length,
  0
);

console.log("V4731_CATEGORY_MANAGER_TESTS_OK");
