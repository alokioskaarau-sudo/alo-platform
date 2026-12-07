import assert from "node:assert/strict";

import {
  intelligentClassification,
  intelligentBrand,
  intelligentFacets
} from "./catalogAgent.intelligence.js";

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

const cases=[
  ["ALO DRINK BOX M","Mystery"],
  ["ALO SNACK BOX S","Mystery"],
  ["ALO MIX BOX S","Mystery"],
  ["ALO SNACK BOX XL","Mystery"],
  ["AIRHEADS WHITE MYSTERY BAR","Candy"],
  ["TWIX CARAMEL CENTRES COOKIES","Cookies"],
  ["HEYYY KAUGUMMI SOUR APPLE","Kaugummi"],
  ["TOXIC WASTE GREEN SOUR CANDY","Candy"],
  ["CHAOS CANDY FREEZE DRIED SOUR WORMS","Freeze Dried"]
];

for(const [title,expected] of cases){

  assert.equal(
    intelligentClassification({
      ...base,title
    })?.subcategory,
    expected,
    title
  );

}

assert.equal(
  intelligentClassification({
    ...base,
    title:"BRATEE PFIRSICH",
    productType:"Soft drinks",
    collections:["drinks","eistee"]
  })?.subcategory,
  "Eistee"
);

assert.equal(
  intelligentBrand(
    "AIRHEADS CHERRY",
    "Perfetti Van Melle USA Inc."
  ),
  "Airheads"
);

assert.equal(
  intelligentBrand(
    "ARIZONA SWEET TEA",
    "Arizona Beverages USA LLC"
  ),
  "AriZona"
);

assert.equal(
  intelligentBrand(
    "BULDAK RAMEN",
    "Samyang Foods Co Ltd"
  ),
  "Buldak"
);

assert.equal(
  intelligentBrand(
    "UNKNOWN PRODUCT",
    "ALO Kiosk"
  ),
  ""
);

const candy=intelligentClassification({
  ...base,
  title:"CHAOS CANDY FREEZE DRIED SOUR WORMS"
});

const facets=intelligentFacets(
  "CHAOS CANDY FREEZE DRIED SOUR WORMS",
  candy
);

assert(facets.tastes.includes("Sauer"));
assert(facets.properties.includes("Knusprig"));

const chips=intelligentClassification({
  ...base,
  title:"TAKIS SPICY WATERMELON"
});

const chipFacets=intelligentFacets(
  "TAKIS SPICY WATERMELON",
  chips
);

assert(chipFacets.tastes.includes("Scharf"));
assert(!chipFacets.tastes.includes("Wassermelone"));

assert.equal(
  intelligentClassification({
    ...base,
    title:"HARIBO TEST",
    subcategory:"Kaugummi"
  })?.subcategory,
  "Kaugummi"
);

console.log("V4728_INTELLIGENCE_TESTS_OK");
