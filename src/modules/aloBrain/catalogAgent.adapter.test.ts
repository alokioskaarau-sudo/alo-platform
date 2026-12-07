import assert from "node:assert/strict";

import {
  analyzeLiveCatalog,
  type ShopifyRow,
  type CoreRow
} from "./catalogAgent.adapter.js";

const p:ShopifyRow={

  id:"gid://shopify/Product/1",

  title:"HARIBO WASSERMELONEN",

  handle:"haribo-wassermelonen",

  vendor:"Haribo",

  productType:"Candy",

  status:"ACTIVE",

  totalInventory:45,

  updatedAt:"2026-12-01T00:00:00Z",

  featuredImage:{url:"test-image"},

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
    "2026-12-01T00:00:00Z"

};

const good=analyzeLiveCatalog([p],[core]);

assert.equal(good.proposals.length,1);
assert.equal(good.stockPriority.length,1);

assert.equal(
  good.decisions[0].classification?.subcategory,
  "Fruchtgummi"
);

assert.equal(
  analyzeLiveCatalog([p],[]).proposals.length,
  0
);

assert.equal(
  analyzeLiveCatalog(
    [p],[core,core]
  ).proposals.length,
  0
);

assert.equal(
  analyzeLiveCatalog(
    [p],
    [{
      ...core,
      age_requirement:"AGE_18"
    }]
  ).proposals.length,
  0
);

assert.equal(
  analyzeLiveCatalog(
    [p],
    [{
      ...core,
      age_requirement_reviewed_at:null
    }]
  ).proposals.length,
  0
);

assert.equal(
  analyzeLiveCatalog(
    [{
      ...p,
      age:null
    }],
    [core]
  ).proposals.length,
  0
);

assert.equal(
  analyzeLiveCatalog(
    [{
      ...p,
      publishedOnPublication:false
    }],
    [core]
  ).proposals.length,
  0
);

assert.equal(
  analyzeLiveCatalog(
    [{
      ...p,
      description:"Ohne Landessprache"
    }],
    [core]
  ).proposals.length,
  0
);

assert.equal(
  analyzeLiveCatalog(
    [{
      ...p,
      collections:{
        nodes:[],
        pageInfo:{hasNextPage:true}
      }
    }],
    [core]
  ).proposals.length,
  0
);

console.log("ADAPTER_TESTS_OK");
