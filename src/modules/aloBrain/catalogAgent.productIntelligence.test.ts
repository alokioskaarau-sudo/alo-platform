import assert from "node:assert/strict";

import type {
  ShopifyRow,
  CoreRow
} from "./catalogAgent.adapter.js";

import {
  buildProductIntelligence,
  createIntelligenceReader,
  canReadProductIntelligence
} from "./catalogAgent.productIntelligenceCore.js";

const now = Date.now();

const reviewedAt =
  new Date(now - 60000).toISOString();

function product(
  id: number,
  age: string | null = "NONE"
): ShopifyRow {
  return {
    id:`gid://shopify/Product/${id}`,
    title:"Synthetic Orange Lemonade",
    handle:`synthetic-lemonade-${id}`,
    vendor:"Synthetic",
    productType:"Drinks > Lemonade",
    status:"ACTIVE",
    totalInventory:12,
    updatedAt:reviewedAt,
    description:"Synthetic test product",
    tags:[],
    featuredImage:{
      url:"https://example.invalid/test.png"
    },
    age:age === null ? null : {value:age},
    subcategory:{value:"Limonaden"},
    publishedOnPublication:true,
    collections:{
      nodes:[{handle:"drinks"}],
      pageInfo:{hasNextPage:false}
    }
  } as ShopifyRow;
}

function core(
  id:number,
  age:string|null = "NONE",
  reviewed:string|null = reviewedAt
):CoreRow {
  return {
    id:String(id+100),
    shopify_product_id:String(id),
    age_requirement:age,
    age_requirement_reviewed_at:reviewed
  } as CoreRow;
}

function pass(name:string){
  console.log("PASS | "+name);
}

async function main(){

  const normal=buildProductIntelligence(
    [product(1)],
    [core(1)],
    now
  );

  assert.equal(normal.total,1);
  assert.equal(normal.accounted,1);
  assert.equal(normal.readOnly,true);

  assert.equal(
    normal.rows[0].age.internalGroup,
    "NONE"
  );

  assert.equal(
    normal.rows[0].age.verified,
    true
  );

  assert.equal(
    normal.rows[0].automaticWriteAllowed,
    false
  );

  pass("REGULAR_PRODUCT_INTELLIGENCE");

  const missing=buildProductIntelligence(
    [product(2,null)],
    [core(2)],
    now
  );

  assert.equal(
    missing.rows[0].age.internalGroup,
    "UNKNOWN"
  );

  assert.equal(
    missing.rows[0].age.verified,
    false
  );

  pass("MISSING_AGE_NOT_ASSUMED");

  const unreviewed=buildProductIntelligence(
    [product(3)],
    [core(3,"NONE",null)],
    now
  );

  assert.equal(
    unreviewed.rows[0].age.internalGroup,
    "UNKNOWN"
  );

  pass("MISSING_REVIEW_NOT_ASSUMED");

  for(const age of ["AGE_16","AGE_18"]){

    const result=buildProductIntelligence(
      [product(4,age)],
      [core(4,age)],
      now
    );

    assert.equal(
      result.rows[0].age.internalGroup,
      age
    );

    assert.equal(
      result.rows[0].suggestedSubcategory,
      null
    );

    assert.equal(
      result.rows[0].automaticWriteAllowed,
      false
    );

    pass("INTERNAL_"+age);
  }

  const conflict=buildProductIntelligence(
    [product(5,"AGE_18")],
    [core(5,"NONE")],
    now
  );

  assert.equal(
    conflict.rows[0].age.internalGroup,
    "UNKNOWN"
  );

  pass("AGE_CONFLICT_DETECTED");

  const duplicate=buildProductIntelligence(
    [product(6)],
    [
      core(6),
      {
        ...core(6),
        id:"999",
        shopify_product_id:
          "gid://shopify/Product/6"
      }
    ],
    now
  );

  assert.equal(
    duplicate.rows[0].coreId,
    null
  );

  assert.equal(
    duplicate.rows[0].age.internalGroup,
    "UNKNOWN"
  );

  pass("DUPLICATE_CORE_IDENTITY_PROTECTED");

  const future=buildProductIntelligence(
    [product(7)],
    [
      core(
        7,
        "NONE",
        new Date(now+60000).toISOString()
      )
    ],
    now
  );

  assert.equal(
    future.rows[0].age.verified,
    false
  );

  pass("FUTURE_REVIEW_REJECTED");

  assert.equal(
    normal.rows[0].inventory.shopifyTotal,
    12
  );

  assert.equal(
    normal.rows[0].inventory.locationVerified,
    false
  );

  pass("LOCATION_STOCK_NOT_ASSUMED");

  let currentTime=now;
  let shopifyReads=0;
  let coreReads=0;

  const reader=createIntelligenceReader({
    now:()=>currentTime,

    readShopify:async()=>{
      shopifyReads++;
      return [product(1)];
    },

    readCore:async()=>{
      coreReads++;
      return [core(1)];
    }
  });

  const results=await Promise.all([
    reader(),
    reader(),
    reader()
  ]);

  assert.equal(shopifyReads,1);
  assert.equal(coreReads,1);
  assert.equal(results[0],results[1]);

  pass("PARALLEL_REQUESTS_DEDUPLICATED");

  await reader();

  assert.equal(shopifyReads,1);

  pass("CACHE_REUSED");

  currentTime+=120001;

  await reader();

  assert.equal(shopifyReads,2);
  assert.equal(coreReads,2);

  pass("CACHE_EXPIRES_CORRECTLY");

  let fail=true;

  const recoveryReader=
    createIntelligenceReader({
      now:()=>now,

      readShopify:()=>{
        if(fail){
          throw Error("SYNTHETIC_READ_FAILURE");
        }

        return Promise.resolve([]);
      },

      readCore:async()=>[]
    });

  await assert.rejects(
    recoveryReader(),
    /SYNTHETIC_READ_FAILURE/
  );

  fail=false;

  const recovered=await recoveryReader();

  assert.equal(recovered.total,0);

  pass("FAILED_CACHE_RECOVERS");

  assert.equal(
    canReadProductIntelligence({
      active:true,
      role:"ADMIN"
    }),
    true
  );

  assert.equal(
    canReadProductIntelligence({
      active:false,
      role:"ADMIN"
    }),
    false
  );

  for(const role of [
    "STAFF",
    "EMPLOYEE",
    "DRIVER",
    "admin",
    null
  ]){
    assert.equal(
      canReadProductIntelligence({
        active:true,
        role
      }),
      false
    );
  }

  assert.equal(
    canReadProductIntelligence(null),
    false
  );

  pass("ADMIN_AUTHORIZATION_POLICY");

  console.log(
    "V4740E_INTELLIGENCE_TESTS_PASSED"
  );
}

main().catch(error=>{
  console.error(error);
  process.exitCode=1;
});
