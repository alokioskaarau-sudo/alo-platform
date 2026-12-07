import assert from "node:assert/strict";

import {
  analyzeCatalogCoverage
} from "./catalogAgent.coverage.js";

import type {
  ShopifyRow,
  CoreRow
} from "./catalogAgent.adapter.js";

const product: ShopifyRow = {
  id: "gid://shopify/Product/999999001",
  title: "HATA RAMUNE STRAWBERRY 200ML",
  handle: "neutral-coverage-test",
  vendor: "Hata",
  productType: "Softdrinks",
  status: "ACTIVE",
  totalInventory: 20,
  onlineStoreUrl: "https://example.invalid/test",
  updatedAt: "2026-12-01T10:00:00Z",
  description: "",
  tags: [],
  featuredImage: {
    url: "https://example.invalid/image.png"
  },
  age: {value: "NONE"},
  subcategory: {value: "Softdrinks"},
  publishedOnPublication: true,
  collections: {
    nodes: [{handle: "drinks"}],
    pageInfo: {hasNextPage: false}
  }
};

const core: CoreRow = {
  id: "999999001",
  shopify_product_id: "999999001",
  age_requirement: "NONE",
  age_requirement_reviewed_at:
    "2026-12-01T10:00:00Z"
};

function check(
  name: string,
  p: ShopifyRow,
  c: CoreRow[],
  expected: string
) {
  const r = analyzeCatalogCoverage([p],c);

  assert.equal(r.total,1);
  assert.equal(r.accounted,1);
  assert.equal(r.rows[0].state,expected);
  assert.equal(r.shopifyWrites,0);
  assert.equal(r.rows[0].automaticWriteAllowed,false);

  console.log("PASS | "+name);
}

check(
  "REGULAR_PRODUCT_COVERED",
  product,[core],"CATALOG_COVERED"
);

check(
  "OUT_OF_STOCK_ACCOUNTED",
  {...product,totalInventory:0},
  [core],"OUT_OF_STOCK"
);

check(
  "UNPUBLISHED_ACCOUNTED",
  {...product,publishedOnPublication:false},
  [core],"NOT_PUBLIC"
);

check(
  "INACTIVE_ACCOUNTED",
  {...product,status:"DRAFT"},
  [core],"INACTIVE"
);

check(
  "MISSING_AGE_BLOCKED",
  {...product,age:null},
  [core],"AGE_REVIEW_REQUIRED"
);

check(
  "SYNTHETIC_AGE_16_REVIEW",
  {...product,age:{value:"AGE_16"}},
  [core],"AGE_REVIEW_AREA"
);

check(
  "SYNTHETIC_AGE_18_REVIEW",
  {...product,age:{value:"AGE_18"}},
  [core],"AGE_REVIEW_AREA"
);

check(
  "DUPLICATE_CORE_LINK_BLOCKED",
  product,[core,{...core,id:"999999002"}],
  "DATA_REVIEW_REQUIRED"
);

check(
  "MISSING_REVIEW_BLOCKED",
  product,
  [{...core,age_requirement_reviewed_at:null}],
  "DATA_REVIEW_REQUIRED"
);

check(
  "MISSING_IMAGE_BLOCKED",
  {...product,featuredImage:null},
  [core],"DATA_REVIEW_REQUIRED"
);

check(
  "INCOMPLETE_COLLECTION_DATA_BLOCKED",
  {
    ...product,
    collections:{
      ...product.collections,
      pageInfo:{hasNextPage:true}
    }
  },
  [core],"DATA_REVIEW_REQUIRED"
);

check(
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
  },
  [core],"DATA_REVIEW_REQUIRED"
);

check(
  "MISSING_SUBCATEGORY_DETECTED",
  {...product,subcategory:null},
  [core],"SUBCATEGORY_MISSING"
);

check(
  "MISSING_COLLECTION_DETECTED",
  {
    ...product,
    collections:{
      nodes:[],
      pageInfo:{hasNextPage:false}
    }
  },
  [core],"COLLECTION_MISSING"
);

assert.throws(
  ()=>analyzeCatalogCoverage(
    [product,product],[core]
  ),
  /COVERAGE_DUPLICATE_IDENTITY/
);

console.log("PASS | DUPLICATE_PRODUCT_BLOCKED");

const empty=analyzeCatalogCoverage([],[]);

assert.equal(empty.total,0);
assert.equal(empty.accounted,0);

console.log("PASS | EMPTY_CATALOG");

console.log("V4737D_COVERAGE_TESTS_PASSED");
