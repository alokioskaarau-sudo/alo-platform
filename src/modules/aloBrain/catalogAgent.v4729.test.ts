import assert from "node:assert/strict";

import {
  intelligentClassification,
  intelligentBrand,
  intelligentFacets
} from "./catalogAgent.intelligence.js";

import {
  analyzeLiveCatalog,
  type ShopifyRow,
  type CoreRow
} from "./catalogAgent.adapter.js";

import type {
  CatalogProduct
} from "./catalogAgent.engine.js";

const base:CatalogProduct={
  id:"TEST",
  title:"",
  active:true,
  published:true,
  inventory:10,
  ageRequirement:"NONE",
  ageReviewed:true,
  collections:[]
};

const forms=[
  ["LAY'S PAPRIKA","Kartoffelchips","Chips"],
  ["CHEETOS CRUNCHY","Cheese Snacks","Chips"],
  ["KINDER JOY","Sweets","Schokolade"],
  ["MARS 51G","Schokoladenriegel","Riegel"],
  ["LUCKY CHARMS CEREAL BAR","Cerealienriegel","Riegel"],
  ["TOKIMEKI CASTELLA","Kuchen","Gebäck"],
  ["I-MEI STRAWBERRY PUFF","Süssgebäck","Gebäck"],
  ["FISHERMAN'S FRIEND","Pastillen","Candy"],
  ["DR PEPPER CREAM SODA","Soft drinks","Softdrinks"],
  ["ALO DRINK BOX M","","Mystery"],
  ["ALO SNACK BOX S","","Mystery"]
];

for(const [title,productType,expected] of forms){

  assert.equal(
    intelligentClassification({
      ...base,title,productType
    })?.subcategory,
    expected,
    title
  );

}

assert.equal(
  intelligentBrand("LAY'S PAPRIKA","PepsiCo"),
  intelligentBrand("LAYS CLASSIC","LAYS")
);

assert.equal(
  intelligentBrand("HATA RAMUNE MANGO","HATA KOSEN"),
  intelligentBrand("RAMUNE COLA","ALO Kiosk")
);

assert.equal(
  intelligentBrand("TOKIMEKI CAKE","TOKIMEKI"),
  intelligentBrand("TOKIMEKI BREAD","Tokimeki")
);

const mystery=intelligentClassification({
  ...base,title:"ALO SNACK BOX XL"
});

assert(
  intelligentFacets(
    "ALO SNACK BOX XL",mystery
  ).properties.includes("XL")
);

const p:ShopifyRow={
  id:"gid://shopify/Product/1",
  title:"LAY'S PAPRIKA",
  handle:"test-lays",
  vendor:"PepsiCo",
  productType:"Kartoffelchips",
  status:"ACTIVE",
  totalInventory:20,
  updatedAt:"2026-12-06T00:00:00Z",
  age:{value:"NONE"},
  featuredImage:{url:"test"},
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
    "2026-12-06T00:00:00Z"
};

const report=analyzeLiveCatalog([p],[core]);

assert.equal(report.proposals.length,1);

assert.equal(
  report.decisions[0].classification?.subcategory,
  "Chips"
);

assert.equal(
  analyzeLiveCatalog(
    [{...p,age:{value:"AGE_18"}}],
    [core]
  ).proposals.length,
  0
);

assert.equal(
  analyzeLiveCatalog(
    [{...p,age:null}],
    [core]
  ).proposals.length,
  0
);

assert.equal(
  analyzeLiveCatalog(
    [p],
    [{...core,age_requirement_reviewed_at:null}]
  ).proposals.length,
  0
);

assert.equal(
  analyzeLiveCatalog(
    [{...p,publishedOnPublication:false}],
    [core]
  ).proposals.length,
  0
);

console.log("V4729_PRODUCT_FORM_TESTS_OK");
console.log("V4729_BRAND_TESTS_OK");
console.log("V4729_ADAPTER_TESTS_OK");
console.log("V4729_SAFETY_TESTS_OK");
