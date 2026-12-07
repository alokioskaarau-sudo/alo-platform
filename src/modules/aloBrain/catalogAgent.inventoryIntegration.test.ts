import assert from "node:assert/strict";

import type {
  ShopifyRow,
  CoreRow
} from "./catalogAgent.adapter.js";

import type {
  InventorySourceRow
} from "./catalogAgent.inventory.js";

import {
  buildProductIntelligence,
  createIntelligenceReader
} from "./catalogAgent.productIntelligenceCore.js";

const NOW =
  Date.parse("2026-12-07T15:00:00Z");

const RECENT =
  "2026-12-07T12:00:00Z";

const product:ShopifyRow = {

  id:"gid://shopify/Product/999999001",

  title:"HATA RAMUNE STRAWBERRY 200ML",

  handle:"hata-ramune-strawberry-test",

  vendor:"HATA",

  productType:"Softdrinks",

  status:"ACTIVE",

  totalInventory:20,

  updatedAt:RECENT,

  featuredImage:{
    url:"https://example.invalid/test.png"
  },

  age:{
    value:"NONE"
  },

  subcategory:{
    value:"Softdrinks"
  },

  publishedOnPublication:true,

  collections:{
    nodes:[
      {handle:"drinks"}
    ],
    pageInfo:{
      hasNextPage:false
    }
  }

};

const core:CoreRow = {

  id:"1001",

  shopify_product_id:"999999001",

  age_requirement:"NONE",

  age_requirement_reviewed_at:
    "2026-12-01T12:00:00Z"

};

function stock(
  store:string,
  quantity:unknown,
  productId="1001",
  timestamp:unknown=RECENT
):InventorySourceRow {

  return {
    product_id:productId,
    store_id:store,
    exact_quantity:quantity,
    updated_at:timestamp
  };

}

function analyze(
  rows:InventorySourceRow[],
  links:CoreRow[]=[core]
){

  return buildProductIntelligence(
    [product],
    links,
    NOW,
    rows
  ).rows[0].inventory;

}

function pass(name:string){
  console.log("PASS | "+name);
}

async function main(){

  const result=analyze([

    stock("aarau",24),
    stock("olten",12),
    stock("online",8)

  ]);

  assert.equal(
    result.shopifyTotal,
    20
  );

  assert.deepEqual(
    result.recordedStock.locations.map(
      x=>x.quantity
    ),
    [24,12,8]
  );

  pass("REAL_INVENTORY_CONTRACT");

  assert.equal(
    result.recordedStock.totalQuantity,
    null
  );

  pass("OVERLAPPING_STOCK_NOT_SUMMED");

  assert.equal(
    result.recordedStock.onlineLiveVerified,
    false
  );

  assert.equal(
    result.locationVerified,
    false
  );

  pass("SNAPSHOT_NOT_MISREPRESENTED_AS_LIVE");

  assert.equal(
    analyze([]).recordedStock.locations[0].quantity,
    null
  );

  pass("MISSING_STOCK_REMAINS_UNKNOWN");

  assert.equal(
    analyze([
      stock("aarau",0)
    ]).recordedStock.locations[0].state,
    "OUT_OF_STOCK"
  );

  pass("RECORDED_ZERO_PRESERVED");

  assert.equal(
    analyze([
      stock("aarau",20,"9999")
    ]).recordedStock.locations[0].quantity,
    null
  );

  pass("UNRELATED_PRODUCT_EXCLUDED");

  assert.equal(
    analyze([
      stock("aarau",20)
    ],[
      core,
      {...core,id:"1002"}
    ]).recordedStock.locations[0].quantity,
    null
  );

  pass("AMBIGUOUS_CORE_LINK_BLOCKED");

  assert.equal(
    analyze([
      stock("aarau",20),
      stock("aarau",30)
    ]).recordedStock.locations[0].state,
    "CONFLICT"
  );

  pass("DUPLICATE_STOCK_BLOCKED");

  assert.equal(
    analyze([
      stock(
        "olten",
        20,
        "1001",
        "2026-11-01T00:00:00Z"
      )
    ]).recordedStock.locations[1].state,
    "STALE"
  );

  pass("STALE_SNAPSHOT_DETECTED");

  assert.equal(
    result.recordedStock
      .deliveryAvailabilityVerified,
    false
  );

  pass("NO_DELIVERY_AVAILABILITY_ASSUMED");

  let calls=0;

  const read=createIntelligenceReader({

    readShopify:async()=>[product],

    readCore:async()=>[core],

    readInventory:async(ids)=>{

      calls++;

      assert.deepEqual(ids,["1001"]);

      return [
        stock("aarau",24),
        stock("online",8)
      ];

    },

    now:()=>NOW

  });

  const [a,b]=await Promise.all([
    read(),
    read()
  ]);

  assert.equal(calls,1);

  assert.equal(a,b);

  assert.equal(
    a.rows[0].inventory
      .recordedStock.locations[0].quantity,
    24
  );

  await read();

  assert.equal(calls,1);

  pass("INVENTORY_BATCH_READ_AND_CACHE");

  let attempts=0;

  const recover=createIntelligenceReader({

    readShopify:async()=>[product],

    readCore:async()=>[core],

    readInventory:async()=>{

      attempts++;

      if(attempts===1){
        throw Error("SYNTHETIC_DB_FAILURE");
      }

      return [
        stock("aarau",11)
      ];

    },

    now:()=>NOW

  });

  await assert.rejects(
    recover(),
    /SYNTHETIC_DB_FAILURE/
  );

  const recovered=await recover();

  assert.equal(
    recovered.rows[0].inventory
      .recordedStock.locations[0].quantity,
    11
  );

  pass("DATABASE_FAILURE_RECOVERY");

  console.log(
    "V4741B_INVENTORY_INTEGRATION_TESTS_PASSED"
  );

}

main().catch(error=>{

  console.error(error);

  process.exitCode=1;

});
