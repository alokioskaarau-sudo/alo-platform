import assert from "node:assert/strict";

import type {
  CatalogProduct
} from "./catalogAgent.engine.js";

import {

  evaluateCorrection,

  reclassifyCatalogProduct,

  isAloMysteryBox,

  mysteryBoxSize,

  mysteryBoxType,

  type CatalogMemory,

  type LiveEvidence

} from "./catalogAgent.correction.js";

const product: CatalogProduct = {

  id: "gid://shopify/Product/123",

  title: "LUCKY CHARMS MARSHMALLOW TREATS BAR USA 24G",

  productType: "RIEGEL",

  vendor: "Lucky Charms",

  subcategory: "Candy",

  ageRequirement: "NONE",

  ageReviewed: true,

  active: true,

  published: true,

  inventory: 10,

  collections: [
    "sweets-candys",
    "alo-builder-riegel"
  ],

  distributionBlocked: false

};

const memory: CatalogMemory = {

  shopifyProductId: product.id,

  productTitle: product.title,

  assignedSubcategory: "Candy",

  assignedCollection: "sweets-candys",

  origin: "ALO_BRAIN",

  verificationState:
    "HISTORICAL_UNVERIFIED"

};

const evidence: LiveEvidence = {

  compareDigest: "test-digest",

  metafieldUpdatedAt:
    "2026-12-07T12:00:00Z",

  collectionsComplete: true,

  ownershipProven: false,

  eligibilityVerified: true

};

const correction = evaluateCorrection(
  product, memory, evidence
);

assert.equal(
  correction.state,
  "CORRECTION_REVIEW_REQUIRED"
);

assert.equal(
  correction.proposed?.subcategory,
  "Riegel"
);

assert.equal(
  correction.automaticWriteAllowed,
  false
);

console.log("CEREAL_BAR_CORRECTION_OK");

assert.equal(

  evaluateCorrection(

    product,

    {...memory,origin:"MANUAL"},

    evidence

  ).state,

  "MANUAL_OR_IDENTITY_PROTECTED"

);

console.log("MANUAL_PROTECTION_OK");

assert.equal(

  evaluateCorrection(

    {...product,subcategory:"Manual value"},

    memory,

    evidence

  ).state,

  "EXTERNAL_CHANGE_PROTECTED"

);

console.log("EXTERNAL_CHANGE_PROTECTION_OK");

assert.equal(

  evaluateCorrection(
    product,null,evidence
  ).state,

  "OWNERSHIP_UNKNOWN"

);

console.log("UNKNOWN_OWNERSHIP_PROTECTED");

assert.equal(

  evaluateCorrection(

    {...product,ageRequirement:"AGE_18"},

    memory,

    evidence

  ).state,

  "ELIGIBILITY_PROTECTED"

);

assert.equal(

  evaluateCorrection(

    {...product,ageReviewed:false},

    memory,

    evidence

  ).state,

  "ELIGIBILITY_PROTECTED"

);

assert.equal(

  evaluateCorrection(

    {...product,distributionBlocked:true},

    memory,

    evidence

  ).state,

  "ELIGIBILITY_PROTECTED"

);

assert.equal(

  evaluateCorrection(

    product,

    memory,

    {...evidence,eligibilityVerified:false}

  ).state,

  "ELIGIBILITY_PROTECTED"

);

console.log("AGE_AND_DISTRIBUTION_PROTECTION_OK");

assert.equal(

  evaluateCorrection(

    product,

    memory,

    {...evidence,collectionsComplete:false}

  ).state,

  "COLLECTION_DATA_INCOMPLETE"

);

console.log("COLLECTION_COMPLETENESS_OK");

assert.equal(

  reclassifyCatalogProduct({

    ...product,

    title:
      "ULTRAPOP YOKOSAN NARUTO COOKIES CREME 350 G",

    productType:
      "Snacks > Cereal Snacks"

  })?.subcategory,

  "Cerealien"

);

console.log("CEREAL_FORM_OVER_FLAVOUR_OK");

for (const title of [

  "ARIZONA FRUIT PUNCH FRUIT JUICE COCKTAIL",

  "ARIZONA WATERMELON FRUIT JUICE COCKTAIL",

  "ARIZONA TROPICAL CHILLZICLE JUICE COCKTAIL"

]) {

  assert.equal(

    reclassifyCatalogProduct({

      ...product,

      title,

      productType: "Softdrinks"

    })?.subcategory,

    "Säfte"

  );

}

console.log("JUICE_DRINK_CONTEXT_OK");

for (const title of [

  "ALO SNACK BOX S",

  "ALO SNACK BOX M",

  "ALO SNACK BOX XL",

  "ALO DRINK BOX S",

  "ALO DRINK BOX M",

  "ALO DRINK BOX XL",

  "ALO MIX BOX S – MYSTERY SNACKS"

]) {

  assert.equal(
    isAloMysteryBox(title),
    true
  );

  assert.ok(
    mysteryBoxSize(title)
  );

  assert.ok(
    mysteryBoxType(title)
  );

}

console.log("SEVEN_ALO_BOX_TYPES_OK");

for (const title of [

  "KITKAT MYSTERY 41.5G",

  "AIRHEADS WHITE MYSTERY BAR",

  "MYSTERY FLAVOUR CANDY"

]) {

  assert.equal(
    isAloMysteryBox(title),
    false
  );

}

console.log("MYSTERY_FALSE_POSITIVES_BLOCKED");

assert.equal(

  evaluateCorrection(

    product,

    memory,

    {...evidence,ownershipProven:true}

  ).automaticWriteAllowed,

  false

);

console.log("AUTOMATIC_OVERWRITE_DISABLED");

console.log("V4733C_ALL_TESTS_PASSED");
