import assert from "node:assert/strict";

import {
  intelligentClassification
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
  [
    "MARS COOKIES CHOCOLATE & CARAMEL",
    "Cookies",
    "Cookies"
  ],
  [
    "COOKIE POP OREO POPCORN",
    "Snacks > Popcorn",
    "Popcorn"
  ],
  [
    "TOKIMEKI CASTELLA CAKE CHOCOLATE",
    "Kuchen",
    "Gebäck"
  ],
  [
    "HATA RAMUNE MOCHI FLAVOUR 200 ML",
    "Softdrinks",
    "Softdrinks"
  ],
  [
    "GLICO POCKY COOKIES & CREAM",
    "",
    "Gebäck"
  ],
  [
    "MOGU MOGU BUBBLE GUM 320 ML",
    "Soft drinks",
    "Softdrinks"
  ],
  [
    "SNACKINGER COATED PEANUTS SOUR CREAM",
    "",
    "Nüsse"
  ],
  [
    "OREO WAFER ROLL VANILLE",
    "",
    "Gebäck"
  ],
  [
    "ROYAL FAMILY MOCHI CHOCOLATE",
    "",
    "Mochi"
  ],
  [
    "CHAOS CANDY FREEZES CHOCOLATE BAR",
    "",
    "Freeze Dried"
  ],
  [
    "ALO SNACK BOX M",
    "",
    "Mystery"
  ],
  [
    "TOXIC WASTE SOUR CANDY",
    "",
    "Candy"
  ]
];

for(const [title,productType,expected] of cases){

  const result=intelligentClassification({
    ...base,
    title,
    productType
  });

  assert.equal(
    result?.subcategory,
    expected,
    title
  );

}

console.log("V4731_PRODUCT_FORM_TESTS="+cases.length);
