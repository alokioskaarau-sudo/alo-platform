import {
  analyzeCatalogProduct,
  classifyCatalogProduct,
  canonicalCatalogBrand,
  type CatalogProduct
} from "./catalogAgent.engine.js";

import assert from "node:assert/strict";

const base: CatalogProduct = {
  id: "TEST",
  title: "",
  active: true,
  published: true,
  inventory: 10,
  ageRequirement: "NONE",
  ageReviewed: true,
  collections: []
};

const cases = [
  ["HARIBO WASSERMELONEN", "Fruchtgummi"],
  ["TOXIC WASTE SOUR CANDY", "Candy"],
  ["HEYYY KAUGUMMI SOUR APPLE", "Kaugummi"],
  ["AIRHEADS GUM WATERMELON", "Kaugummi"],
  ["AIRHEADS CHERRY BAR", "Candy"],
  ["CHAOS CANDY FREEZES MARSHMALLOW", "Freeze Dried"],
  ["TONYS FREEZE DRIED STRAWBERRY", "Freeze Dried"],
  ["TWIX CARAMEL CENTRES COOKIES", "Cookies"],
  ["OREO ENROBED", "Cookies"],
  ["TAKIS BLUE HEAT", "Chips"],
  ["BULDAK RAMEN", "Ramen"],
  ["CAPRI SUN ICE POPS", "Wassereis"],
  ["ALO MYSTERY BOX XL", "Mystery"],
  ["JARRITOS MANGO", "Limonaden"],
  ["RED BULL ZERO", "Energy"]
];

for (const [title, expected] of cases) {

  assert.equal(
    classifyCatalogProduct({
      ...base,
      title
    })?.subcategory,
    expected,
    title
  );

}

assert.equal(
  canonicalCatalogBrand("Arizona Iced Tea"),
  canonicalCatalogBrand("AriZona")
);

assert.equal(
  canonicalCatalogBrand("Coca Cola"),
  canonicalCatalogBrand("Coca-Cola")
);

for (const age of [null, "AGE_16", "AGE_18"]) {

  const decision = analyzeCatalogProduct({
    ...base,
    title: "TEST CANDY",
    ageRequirement: age
  });

  assert.equal(decision.state, "RESTRICTED");
  assert.equal(decision.actions.length, 0);

}

assert.equal(
  analyzeCatalogProduct({
    ...base,
    title: "TEST CANDY",
    ageReviewed: false
  }).actions.length,
  0
);

assert.equal(
  analyzeCatalogProduct({
    ...base,
    title: "TEST CANDY",
    published: false
  }).state,
  "NOT_PUBLIC"
);

assert.equal(
  analyzeCatalogProduct({
    ...base,
    title: "TEST CANDY",
    distributionBlocked: true
  }).actions.length,
  0
);

assert.equal(
  analyzeCatalogProduct({
    ...base,
    title: "UNKNOWN ITEM"
  }).state,
  "REVIEW_REQUIRED"
);

assert.equal(
  analyzeCatalogProduct({
    ...base,
    title: "TEST CANDY",
    subcategory: "Candy",
    inventory: 0,
    collections: ["sweets-candys"]
  }).state,
  "OUT_OF_STOCK"
);

assert.equal(
  analyzeCatalogProduct({
    ...base,
    title: "TEST CANDY",
    subcategory: "Candy",
    collections: ["sweets-candys"]
  }).state,
  "READY"
);

assert.equal(
  analyzeCatalogProduct({
    ...base,
    title: "TEST CANDY"
  }).state,
  "MISSING_COLLECTION"
);

assert.equal(
  analyzeCatalogProduct({
    ...base,
    title: "TEST CANDY",
    collections: ["sweets-candys"]
  }).state,
  "MISSING_SUBCATEGORY"
);

console.log("CATALOG_CLASSIFICATION_TESTS_OK");
console.log("BRAND_NORMALIZATION_TESTS_OK");
console.log("RESTRICTED_BOUNDARY_TESTS_OK");
console.log("PUBLICATION_BOUNDARY_TESTS_OK");
console.log("INVENTORY_TESTS_OK");
console.log("V4726_ENGINE_TESTS_COMPLETE");
