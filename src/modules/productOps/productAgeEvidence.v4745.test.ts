import assert from "node:assert/strict";

import {
  resolveProductAgeEvidence as resolve
} from "./productAgeEvidence.v4745.js";

const now=Date.parse("2026-12-07T12:00:00Z");

const reviewed="2026-12-01T12:00:00Z";

let passed=0;

function test(
  name:string,
  age:unknown,
  date:unknown,
  expected:string|null
){
  const r=resolve(age,date,now);

  assert.equal(
    r.ageRequirement,
    expected,
    name
  );

  assert.equal(
    r.ageRequirementReviewed,
    expected!==null,
    name
  );

  assert.equal(
    r.internalGroup,
    expected??"UNKNOWN",
    name
  );

  assert.equal(
    r.ageRequirementReviewedAt,
    expected!==null
      ?new Date(reviewed).toISOString()
      :null,
    name
  );

  passed++;

  console.log("PASS | "+name);
}

for(const age of ["NONE","AGE_16","AGE_18"]){

  test(
    "REVIEWED_"+age,
    age,reviewed,age
  );

  test(
    "DATABASE_DATE_"+age,
    age,new Date(reviewed),age
  );

  test(
    "MISSING_REVIEW_"+age,
    age,null,null
  );

  test(
    "INVALID_REVIEW_"+age,
    age,"invalid",null
  );

  test(
    "FUTURE_REVIEW_"+age,
    age,"2099-01-01T00:00:00Z",null
  );
}

test(
  "UNKNOWN_NOT_NONE",
  null,reviewed,null
);

test(
  "MISSING_CLASS",
  undefined,reviewed,null
);

test(
  "EMPTY_CLASS",
  "",reviewed,null
);

test(
  "INVALID_CLASS",
  "INVALID",reviewed,null
);

test(
  "INVALID_DATABASE_DATE",
  "NONE",new Date(NaN),null
);

test(
  "BOOLEAN_REVIEW_NOT_ACCEPTED",
  "NONE",true,null
);

test(
  "NUMERIC_REVIEW_NOT_ACCEPTED",
  "NONE",123,null
);

assert.equal(passed,22);

console.log("TESTS_PASSED="+passed);
console.log("V4745B_AGE_EVIDENCE_TESTS_PASSED");
