import test from "node:test";
import assert from "node:assert/strict";

import {
  quoteDriverCommissionV4303 as quote
} from "./aloNowDriverTariff.v4303.js";

test("V631 original driver tariff", () => {

  assert.equal(
    quote(1000).quotedCommissionRappen,270
  );

  assert.equal(
    quote(1880).quotedCommissionRappen,332
  );

  assert.equal(
    quote(5000).quotedCommissionRappen,550
  );

  assert.equal(
    quote(6000).quotedCommissionRappen,620
  );

});

test("Commission never exceeds CHF 9", () => {

  for (const metres of [
    10000,10360,12000,20260,30000,100000
  ]) {

    assert.equal(
      quote(metres).quotedCommissionRappen,900
    );

  }

});

test("Invalid distance rejected", () => {

  for (const metres of [
    0,-1,NaN,Infinity,1.5
  ]) {

    assert.throws(() => quote(metres));

  }

});

test("Three completed deliveries", () => {

  const total = [1880,10360,20260]
    .map(m=>quote(m).quotedCommissionRappen)
    .reduce((a,b)=>a+b,0);

  assert.equal(total,2132);

});

test("Commission is monotonic", () => {

  let last=0;

  for(let m=1;m<=30000;m+=17){

    const current=
      quote(m).quotedCommissionRappen;

    assert.ok(current>=last);
    assert.ok(current<=900);

    last=current;

  }

});
