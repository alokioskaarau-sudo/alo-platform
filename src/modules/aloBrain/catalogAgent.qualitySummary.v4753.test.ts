import assert from "node:assert/strict";

import {
  summarizeCatalogQualityV4753 as summary
} from "./catalogAgent.qualitySummary.v4753.js";

const complete={
  id:"synthetic-1",
  categoryQuality:{
    issues:[],
    structuralReviewRequired:false
  }
};

const review={
  id:"synthetic-2",
  categoryQuality:{
    issues:[
      "SUBCATEGORY_MISSING",
      "MULTIPLE_PRIMARY_COLLECTIONS",
      "SUBCATEGORY_MISSING"
    ],
    structuralReviewRequired:true
  }
};

const unknown={
  id:"synthetic-3"
};

const result=summary([
  complete,
  review,
  unknown
]);

assert.equal(result.total,3);
assert.equal(result.complete,1);
assert.equal(result.review,1);
assert.equal(result.unknown,1);

assert.equal(
  result.issueCounts.SUBCATEGORY_MISSING,
  1
);

assert.equal(
  result.issueCounts.MULTIPLE_PRIMARY_COLLECTIONS,
  1
);

assert.equal(
  result.automaticWriteAllowed,
  false
);

console.log("PASS | QUALITY_SUMMARY");
console.log("PASS | DUPLICATE_ISSUES_COUNTED_ONCE");
console.log("PASS | UNKNOWN_NOT_COMPLETE");
console.log("PASS | READ_ONLY");

assert.throws(
  ()=>summary([complete,complete]),
  /INVALID_CATALOG_IDENTITY/
);

console.log("PASS | DUPLICATE_PRODUCT_BLOCKED");

assert.equal(
  summary([]).total,
  0
);

console.log("PASS | EMPTY_CATALOG");

assert.equal(
  summary([{
    id:"synthetic-4",
    categoryQuality:{
      issues:["SUBCATEGORY_MISSING"],
      structuralReviewRequired:false
    }
  }]).unknown,
  1
);

console.log("PASS | INCONSISTENT_EVIDENCE");

console.log("V4753_QUALITY_TESTS_PASSED");
