import assert from "node:assert/strict";

import {
  decideProductAgeUpdate as decide
} from "./productAgeAuthorization.v4745.js";

const now =
  Date.parse("2026-12-07T12:00:00Z");

const reviewed =
  "2026-12-01T12:00:00Z";

const admin={
  active:true,
  role:"ADMIN"
};

const staff={
  active:true,
  role:"STAFF"
};

type Input=Parameters<typeof decide>[0];

const baseline:Input={
  actor:staff,
  requestedReview:true,
  requestedAge:"NONE",
  existingAge:"NONE",
  existingReviewedAt:reviewed
};

let passed=0;

function test(
  name:string,
  changes:Partial<Input>,
  expected:ReturnType<typeof decide>
){
  assert.equal(
    decide({...baseline,...changes},now),
    expected,
    name
  );

  passed++;
  console.log("PASS | "+name);
}

test("STAFF_NORMAL_EDIT",{
  requestedReview:false
},"PRESERVE");

test("STAFF_LEGACY_REVIEW_PAYLOAD",{},
  "PRESERVE");

test("ADMIN_NORMAL_EDIT",{
  actor:admin
},"PRESERVE");

test("MISSING_REVIEW_FLAG",{
  requestedReview:undefined
},"PRESERVE");

test("STAFF_NEW_REVIEW_BLOCKED",{
  existingReviewedAt:null
},"FORBIDDEN");

test("ADMIN_NEW_REVIEW",{
  actor:admin,
  existingReviewedAt:null
},"CONFIRM");

test("INVALID_TIMESTAMP_BLOCKED",{
  existingReviewedAt:"invalid"
},"FORBIDDEN");

test("FUTURE_TIMESTAMP_BLOCKED",{
  existingReviewedAt:
    "2099-01-01T00:00:00Z"
},"FORBIDDEN");

test("INVALID_CLASS",{
  requestedAge:"UNKNOWN"
},"INVALID");

test("NULL_CLASS",{
  requestedAge:null
},"INVALID");

test("INACTIVE_ADMIN_BLOCKED",{
  actor:{active:false,role:"ADMIN"},
  existingReviewedAt:null
},"FORBIDDEN");

test("UNAUTHENTICATED_REVIEW_BLOCKED",{
  actor:null,
  existingReviewedAt:null
},"FORBIDDEN");

test("DATABASE_DATE_SUPPORTED",{
  existingReviewedAt:new Date(reviewed)
},"PRESERVE");

test("SYNTHETIC_16_PRESERVED",{
  requestedAge:"AGE_16",
  existingAge:"AGE_16"
},"PRESERVE");

test("SYNTHETIC_18_PRESERVED",{
  requestedAge:"AGE_18",
  existingAge:"AGE_18"
},"PRESERVE");

test("UNAUTHORIZED_CLASS_CHANGE",{
  requestedAge:"NONE",
  existingAge:"AGE_18"
},"FORBIDDEN");

test("AUTHORIZED_INTERNAL_REVIEW",{
  actor:admin,
  requestedAge:"AGE_18",
  existingAge:"NONE"
},"CONFIRM");

test("FALSE_FLAG_CANNOT_CHANGE_CLASS",{
  requestedReview:false,
  requestedAge:"NONE",
  existingAge:"AGE_18"
},"PRESERVE");

assert.equal(passed,18);

console.log("AGE_UPDATE_TESTS_PASSED="+passed);
