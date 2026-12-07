import assert from "node:assert/strict";

import {
  analyzeProductInventory,
  type InventorySourceRow
} from "./catalogAgent.inventory.js";

const NOW =
  Date.parse("2026-12-07T15:00:00Z");

const recent =
  "2026-12-07T12:00:00Z";

function row(
  store: string,
  quantity: unknown,
  updatedAt: unknown = recent,
  productId = "1001"
): InventorySourceRow {

  return {
    product_id:productId,
    store_id:store,
    exact_quantity:quantity,
    updated_at:updatedAt
  };

}

function run(
  name: string,
  fn: () => void
) {
  fn();
  console.log("PASS | "+name);
}

function analyze(
  rows: InventorySourceRow[]
) {

  return analyzeProductInventory(
    "1001",
    rows,
    NOW
  );

}

run("SEPARATE_LOCATION_STOCK",()=>{

  const r=analyze([
    row("aarau",24),
    row("olten",12),
    row("online",8)
  ]);

  assert.deepEqual(
    r.locations.map(x=>x.quantity),
    [24,12,8]
  );

  assert.equal(r.totalQuantity,44);

  assert.equal(r.locationVerified,true);

});

run("CONFIRMED_ZERO",()=>{

  const r=analyze([
    row("aarau",0)
  ]);

  assert.equal(
    r.locations[0].state,
    "OUT_OF_STOCK"
  );

  assert.equal(
    r.locations[0].available,
    false
  );

});

run("MISSING_IS_NOT_ZERO",()=>{

  const r=analyze([]);

  assert.equal(
    r.locations[0].state,
    "UNKNOWN"
  );

  assert.equal(
    r.locations[0].quantity,
    null
  );

  assert.equal(r.totalQuantity,null);

});

run("NULL_IS_NOT_ZERO",()=>{

  const r=analyze([
    row("aarau",null)
  ]);

  assert.equal(
    r.locations[0].state,
    "UNKNOWN"
  );

});

run("DUPLICATE_LOCATION_BLOCKED",()=>{

  const r=analyze([
    row("aarau",24),
    row("aarau",30)
  ]);

  assert.equal(
    r.locations[0].state,
    "CONFLICT"
  );

  assert.equal(r.totalQuantity,null);

});

run("INVALID_QUANTITIES_BLOCKED",()=>{

  for(const value of [
    -1,
    1.5,
    "",
    false,
    Infinity,
    NaN,
    "abc",
    "1e3",
    Number.MAX_SAFE_INTEGER + 1
  ]){

    const r=analyze([
      row("aarau",value)
    ]);

    assert.equal(
      r.locations[0].state,
      "INVALID"
    );

  }

});

run("DATABASE_NUMERIC_STRING",()=>{

  const r=analyze([
    row("aarau","15")
  ]);

  assert.equal(
    r.locations[0].quantity,
    15
  );

});

run("STALE_STOCK_NOT_VERIFIED",()=>{

  const r=analyze([
    row(
      "aarau",
      50,
      "2026-11-01T12:00:00Z"
    )
  ]);

  assert.equal(
    r.locations[0].state,
    "STALE"
  );

  assert.equal(
    r.locations[0].quantity,
    50
  );

  assert.equal(
    r.locations[0].available,
    null
  );

});

run("FUTURE_TIMESTAMP_BLOCKED",()=>{

  const r=analyze([
    row(
      "aarau",
      10,
      "2027-01-01T12:00:00Z"
    )
  ]);

  assert.equal(
    r.locations[0].state,
    "INVALID"
  );

});

run("MISSING_TIMESTAMP_BLOCKED",()=>{

  const r=analyze([
    row("aarau",10,null)
  ]);

  assert.equal(
    r.locations[0].verified,
    false
  );

});

run("OTHER_PRODUCT_EXCLUDED",()=>{

  const r=analyze([
    row("aarau",100,recent,"1002")
  ]);

  assert.equal(
    r.locations[0].state,
    "UNKNOWN"
  );

});

run("MISSING_CORE_ID_BLOCKED",()=>{

  const r=analyzeProductInventory(
    null,
    [row("aarau",10)],
    NOW
  );

  assert.equal(r.totalQuantity,null);

  assert.equal(r.locationVerified,false);

});

run("PARTIAL_STOCK_NOT_COMPLETE",()=>{

  const r=analyze([
    row("aarau",15)
  ]);

  assert.equal(r.totalQuantity,null);

  assert.equal(r.locationVerified,false);

  assert.equal(
    r.availableAtAnyLocation,
    true
  );

});

run("ALL_LOCATIONS_EMPTY",()=>{

  const r=analyze([
    row("aarau",0),
    row("olten",0),
    row("online",0)
  ]);

  assert.equal(r.totalQuantity,0);

  assert.equal(
    r.availableAtAnyLocation,
    false
  );

});

run("UNKNOWN_LOCATION_IGNORED",()=>{

  const r=analyze([
    row("unknown-warehouse",100)
  ]);

  assert.equal(r.totalQuantity,null);

  assert.equal(r.unknownLocations,3);

});

run("LOCATION_NORMALIZATION",()=>{

  const r=analyze([
    row(" AARAU ",15)
  ]);

  assert.equal(
    r.locations[0].quantity,
    15
  );

});

run("READ_ONLY_AND_NO_DELIVERY_ASSUMPTIONS",()=>{

  const r=analyze([
    row("aarau",10)
  ]);

  assert.equal(
    r.automaticWriteAllowed,
    false
  );

  assert.equal(
    r.deliveryAvailabilityVerified,
    false
  );

});

console.log("V4741A_INVENTORY_TESTS_PASSED");
