import assert from "node:assert/strict";
import test from "node:test";
import { isNeutralAgePilotEvidenceV4631 as eligible } from "./aloNowNeutralAgePilot.v4631.js";

const oid="gid://shopify/Order/101";
const pid="gid://shopify/Product/201";
const fixture=()=>({
  data:{order:{
    id:oid,test:true,cancelledAt:null as string|null,displayFinancialStatus:"PAID",
    lineItems:{pageInfo:{hasNextPage:false},edges:[{
      node:{id:"gid://shopify/LineItem/301",quantity:1,
        variant:{product:{id:pid,title:"ALO NOW ALTERSPRÜFUNG TESTARTIKEL",
          ageRequirement:{value:"AGE_18"}}}}
    }]}
  }}
});
test("Explicit neutral Shopify test order accepted",()=>{
  assert.equal(eligible(fixture(),oid,pid),true);
});
test("Real orders never qualify",()=>{
  const f=fixture();f.data.order.test=false;
  assert.equal(eligible(f,oid,pid),false);
});
test("Wrong order or product cannot qualify",()=>{
  assert.equal(eligible(fixture(),"gid://shopify/Order/102",pid),false);
  assert.equal(eligible(fixture(),oid,"gid://shopify/Product/202"),false);
});
test("Product title and age classification must match exactly",()=>{
  const f=fixture();f.data.order.lineItems.edges[0].node.variant.product.title="Ordinary merchandise";
  assert.equal(eligible(f,oid,pid),false);
  const g=fixture();g.data.order.lineItems.edges[0].node.variant.product.ageRequirement.value="NONE";
  assert.equal(eligible(g,oid,pid),false);
});
test("Pagination or unknown pagination blocked",()=>{
  const f=fixture();f.data.order.lineItems.pageInfo.hasNextPage=true;
  assert.equal(eligible(f,oid,pid),false);
  const g=fixture();delete (g.data.order.lineItems as Partial<typeof g.data.order.lineItems>).pageInfo;
  assert.equal(eligible(g,oid,pid),false);
});
test("No unpaid or cancelled order",()=>{
  const f=fixture();f.data.order.displayFinancialStatus="PENDING";
  assert.equal(eligible(f,oid,pid),false);
  const g=fixture();g.data.order.cancelledAt="2026-12-06T12:00:00Z";
  assert.equal(eligible(g,oid,pid),false);
});
test("No mixed orders or changed quantities",()=>{
  const f=fixture();f.data.order.lineItems.edges.push(f.data.order.lineItems.edges[0]);
  assert.equal(eligible(f,oid,pid),false);
  const g=fixture();g.data.order.lineItems.edges[0].node.quantity=2;
  assert.equal(eligible(g,oid,pid),false);
});
test("Malformed data and GraphQL errors blocked",()=>{
  assert.equal(eligible(null,oid,pid),false);
  assert.equal(eligible({errors:[{}],...fixture()},oid,pid),false);
  const f=fixture();(f.data.order.lineItems.edges as unknown[])[0]=null;
  assert.equal(eligible(f,oid,pid),false);
});
