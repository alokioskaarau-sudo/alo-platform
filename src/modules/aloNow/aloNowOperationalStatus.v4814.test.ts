import test from "node:test";
import assert from "node:assert/strict";

import {
  deriveOperationalStatusV4814 as derive
} from "./aloNowOperationalStatus.v4814.js";

const paid = {
  requestStatus:"DRIVER_ACCEPTED",
  paymentPhase:"PAYMENT_CONFIRMED",
  paymentMethod:"ONLINE",
  paymentEvidence:"ONLINE_PAYMENT_VERIFIED",
  deliveryStatus:"DRIVER_ASSIGNED",
  packStatus:"NEW",
  driverId:"10",
  viewerId:"10"
};

test("Confirmed payment is visible to assigned driver",()=>{
  const result=derive(paid);
  assert.equal(result.paymentStatus,"VERIFIED");
  assert.equal(result.stage,"PAID_ASSIGNED");
  assert.equal(result.mayRequestPacking,true);
});

test("Admin observer sees paid state without pack permission",()=>{
  const result=derive({...paid,viewerId:"20"});
  assert.equal(result.verified,true);
  assert.equal(result.mayRequestPacking,false);
});

test("Foreign driver cannot edit packing",()=>{
  const result=derive({
    ...paid,viewerId:"20",packStatus:"PACKING",
    packOwnerId:"10"
  });
  assert.equal(result.mayEditPackItems,false);
});

test("Owner can continue packing",()=>{
  const result=derive({
    ...paid,packStatus:"PACKING",packOwnerId:"10"
  });
  assert.equal(result.stage,"PACKING");
  assert.equal(result.mayEditPackItems,true);
});

test("Existing foreign pack owner blocks claim",()=>{
  assert.equal(derive({
    ...paid,packOwnerId:"20"
  }).mayRequestPacking,false);
});

test("Missing Shopify evidence cannot authorize packing",()=>{
  assert.equal(derive({
    ...paid,paymentEvidence:null
  }).mayRequestPacking,false);
});

test("Payment lookup error is not unpaid",()=>{
  const result=derive({
    ...paid,paymentCheckFailed:true
  });
  assert.equal(result.paymentStatus,"UNAVAILABLE");
  assert.equal(result.mayRequestPacking,false);
});

test("Awaiting payment remains visible",()=>{
  assert.equal(derive({
    ...paid,paymentPhase:"AWAITING_PAYMENT",
    paymentEvidence:null
  }).stage,"AWAITING_PAYMENT");
});

test("Cash is not verified online payment",()=>{
  assert.equal(derive({
    ...paid,paymentMethod:"CASH"
  }).verified,false);
});

test("Cancelled order cannot be packed",()=>{
  assert.equal(derive({
    ...paid,deliveryStatus:"CANCELLED"
  }).mayRequestPacking,false);
});

test("Packed state is independent of request state",()=>{
  assert.equal(derive({
    ...paid,packStatus:"PACKED"
  }).stage,"PACKED");
});

test("Ready for pickup overrides stale request state",()=>{
  assert.equal(derive({
    ...paid,deliveryStatus:"READY_FOR_PICKUP"
  }).stage,"READY_FOR_PICKUP");
});

test("Live delivery stage is visible",()=>{
  const result=derive({
    ...paid,deliveryStatus:"ON_THE_WAY"
  });
  assert.equal(result.stage,"IN_DELIVERY");
  assert.equal(result.mayRequestPacking,false);
});

test("Delivered without completed workflow needs review",()=>{
  assert.equal(derive({
    ...paid,deliveryStatus:"DELIVERED"
  }).stage,"DELIVERED_REVIEW");
});

test("Completed delivery remains in history",()=>{
  const result=derive({
    ...paid,deliveryStatus:"DELIVERED",
    packStatus:"COMPLETED"
  });
  assert.equal(result.stage,"COMPLETED");
  assert.equal(result.mayRequestPacking,false);
});

test("Archived requests cannot be packed",()=>{
  assert.equal(derive({
    ...paid,archived:true
  }).mayRequestPacking,false);
});

test("Identity conflict blocks packing",()=>{
  assert.equal(derive({
    ...paid,identityConflict:true
  }).mayRequestPacking,false);
});

test("Unknown pack workflow cannot authorize packing",()=>{
  assert.equal(derive({
    ...paid,packStatus:null
  }).mayRequestPacking,false);
});

test("Driver assignment alone cannot authorize editing",()=>{
  assert.equal(derive(paid).mayEditPackItems,false);
});
