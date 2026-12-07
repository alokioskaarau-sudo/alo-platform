import assert from "node:assert/strict";

import {
  analyzeCategoryQuality
} from "./catalogAgent.categoryQuality.js";

const regular = {
  target:"drinks",
  subcategory:"Limonaden",
  collections:["drinks"],
  collectionsComplete:true
};

function test(
  name:string,
  run:()=>void
){
  run();
  console.log("PASS | "+name);
}

test("CORRECT_CATEGORY",()=>{

  const result=analyzeCategoryQuality(
    regular
  );

  assert.equal(
    result.issues.length,0
  );

});

test("MISSING_SUBCATEGORY",()=>{

  const result=analyzeCategoryQuality({
    ...regular,
    subcategory:null
  });

  assert(
    result.issues.includes(
      "SUBCATEGORY_MISSING"
    )
  );

});

test("EMPTY_SUBCATEGORY",()=>{

  const result=analyzeCategoryQuality({
    ...regular,
    subcategory:" "
  });

  assert(
    result.issues.includes(
      "SUBCATEGORY_MISSING"
    )
  );

});

test("MULTIPLE_PRIMARY_COLLECTIONS",()=>{

  const result=analyzeCategoryQuality({
    ...regular,
    collections:[
      "drinks",
      "snacks-1"
    ]
  });

  assert(
    result.issues.includes(
      "MULTIPLE_PRIMARY_COLLECTIONS"
    )
  );

});

test("WRONG_PRIMARY_COLLECTION",()=>{

  const result=analyzeCategoryQuality({
    ...regular,
    collections:["snacks-1"]
  });

  assert(
    result.issues.includes(
      "PRIMARY_COLLECTION_MISMATCH"
    )
  );

});

test("MISSING_PRIMARY_COLLECTION",()=>{

  const result=analyzeCategoryQuality({
    ...regular,
    collections:[]
  });

  assert(
    result.issues.includes(
      "PRIMARY_COLLECTION_MISSING"
    )
  );

});

test("SECONDARY_COLLECTIONS_ALLOWED",()=>{

  const result=analyzeCategoryQuality({
    ...regular,
    collections:[
      "drinks",
      "trending-new",
      "jarritos"
    ]
  });

  assert.equal(
    result.issues.length,0
  );

});

test("UNKNOWN_CATEGORY",()=>{

  const result=analyzeCategoryQuality({
    ...regular,
    target:null
  });

  assert(
    result.issues.includes(
      "PRIMARY_CATEGORY_REVIEW"
    )
  );

});

test("INCOMPLETE_COLLECTIONS",()=>{

  const result=analyzeCategoryQuality({
    ...regular,
    collections:[],
    collectionsComplete:false
  });

  assert(
    result.issues.includes(
      "CATEGORY_EVIDENCE_INCOMPLETE"
    )
  );

  assert(
    !result.issues.includes(
      "PRIMARY_COLLECTION_MISSING"
    )
  );

});

test("DUPLICATE_MEMBERSHIP_NORMALIZED",()=>{

  const result=analyzeCategoryQuality({
    ...regular,
    collections:[
      "drinks",
      "drinks"
    ]
  });

  assert.equal(
    result.primaryMemberships.length,1
  );

  assert.equal(
    result.issues.length,0
  );

});

test("READ_ONLY_BOUNDARY",()=>{

  const result=analyzeCategoryQuality(
    regular
  );

  assert.equal(
    result.automaticWriteAllowed,false
  );

  assert.equal(
    result.publicationPermission,false
  );

});

console.log(
  "V4743A_CATEGORY_QUALITY_TESTS_PASSED"
);
