import assert from "node:assert/strict";

import {
  canConfirmProductAgeReview as canConfirm,
  requiresProductAgeReviewAuthorization as requiresAuth
} from "./productAgeAuthorization.v4745.js";

const cases: Array<{
  name: string;
  actor: unknown;
  allowed: boolean;
}> = [
  {
    name: "ACTIVE_ADMIN",
    actor: {active:true,role:"ADMIN"},
    allowed:true
  },
  {
    name:"INACTIVE_ADMIN",
    actor:{active:false,role:"ADMIN"},
    allowed:false
  },
  {
    name:"STAFF",
    actor:{active:true,role:"STAFF"},
    allowed:false
  },
  {
    name:"EMPLOYEE",
    actor:{active:true,role:"EMPLOYEE"},
    allowed:false
  },
  {
    name:"MANAGER",
    actor:{active:true,role:"MANAGER"},
    allowed:false
  },
  {
    name:"UNAUTHENTICATED",
    actor:null,
    allowed:false
  },
  {
    name:"MISSING_ACTIVE_STATE",
    actor:{role:"ADMIN"},
    allowed:false
  },
  {
    name:"INVALID_ACTIVE_STATE",
    actor:{active:"true",role:"ADMIN"},
    allowed:false
  },
  {
    name:"INVALID_ROLE",
    actor:{active:true,role:"admin"},
    allowed:false
  },
  {
    name:"FORGED_ROLE_STRING",
    actor:"ADMIN",
    allowed:false
  },
  {
    name:"EMPTY_ACTOR",
    actor:{},
    allowed:false
  },
  {
    name:"ARRAY_ACTOR",
    actor:[{active:true,role:"ADMIN"}],
    allowed:false
  }
];

for(const c of cases){

  assert.equal(
    canConfirm(c.actor),
    c.allowed,
    c.name
  );

  console.log("PASS | "+c.name);
}

assert.equal(requiresAuth(true),true);
console.log("PASS | EXPLICIT_REVIEW_REQUIRES_ADMIN");

assert.equal(requiresAuth(false),false);
console.log("PASS | NORMAL_EDIT_PRESERVED");

assert.equal(requiresAuth(undefined),false);
console.log("PASS | MISSING_REVIEW_DOES_NOT_AUTHORIZE");

assert.equal(requiresAuth("true"),false);
console.log("PASS | INVALID_REVIEW_FLAG_NOT_ACCEPTED");

console.log("AUTHORIZATION_TESTS_PASSED=16");
