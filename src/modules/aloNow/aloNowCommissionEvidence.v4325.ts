/**
 * ALO NOW V4325
 * Independent Shopify payment evidence.
 * Read-only. No refund, booking or payout.
 */

import {
  getShopifyOrderById
} from "../../integrations/shopify/orders.js";

function moneyRappenV4325(
  value:unknown
):number|null {

  if(
    typeof value!=="string" &&
    typeof value!=="number"
  ){
    return null;
  }

  const s=String(value);

  if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(s)){
    return null;
  }

  const [whole,decimal=""]=s.split(".");

  const amount=
    Number(whole)*100+
    Number(decimal.padEnd(2,"0"));

  return Number.isSafeInteger(amount)
    ?amount
    :null;
}

function readMoneyV4325(set:any){

  if(set?.shopMoney?.currencyCode!=="CHF"){
    return null;
  }

  return moneyRappenV4325(
    set.shopMoney.amount
  );
}

export async function verifyCommissionEvidenceV4325(
  orderId:string
){

  if(
    !/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/.test(orderId)
  ){
    throw new Error("INVALID_ORDER_ID");
  }

  const order=await getShopifyOrderById(orderId);

  if(!order || order.id!==orderId){
    throw new Error("SHOPIFY_ORDER_MISMATCH");
  }

  const data:any=order;

  const financialStatus=
    String(data.displayFinancialStatus??"")
      .toUpperCase();

  const fulfillmentStatus=
    String(data.displayFulfillmentStatus??"")
      .toUpperCase();

  const total=readMoneyV4325(
    data.totalPriceSet
  );

  const outstanding=readMoneyV4325(
    data.totalOutstandingSet
  );

  const refunded=readMoneyV4325(
    data.totalRefundedSet
  );

  const cancellationKnown=
    Object.prototype.hasOwnProperty.call(
      data,"cancelledAt"
    );

  const cancelled=data.cancelledAt!=null;

  // ALO_NOW_V4329
  const discount=readMoneyV4325(
    data.totalDiscountsSet
  );

  const completed=
    financialStatus==="PAID" &&
    fulfillmentStatus==="FULFILLED" &&
    cancellationKnown &&
    !cancelled &&
    total!==null &&
    total>=0 &&
    outstanding===0 &&
    refunded===0;

  const paymentClassification=
    !completed
      ?"PAYMENT_REVIEW_REQUIRED"
      :total!==null && total>0
        ?"PAID_POSITIVE_TOTAL"
        :total===0 && discount!==null && discount>0
          ?"FULLY_DISCOUNTED"
          :"ZERO_TOTAL_REVIEW_REQUIRED";

  // Fully discounted orders require a separate
  // commission eligibility decision.
  const verified=
    paymentClassification==="PAID_POSITIVE_TOTAL";

  return {

    orderId,

    financialStatus,

    fulfillmentStatus,

    totalRappen:total,

    discountRappen:discount,

    paymentClassification,

    completed,

    fullyDiscounted:
      paymentClassification==="FULLY_DISCOUNTED",

    outstandingRappen:outstanding,

    refundedRappen:refunded,

    cancellationKnown,

    cancelled,

    verified,

    checkedAt:new Date().toISOString(),

    status:verified
      ?"SHOPIFY_EVIDENCE_CONFIRMED"
      :paymentClassification==="FULLY_DISCOUNTED"
        ?"DISCOUNTED_ORDER_COMMISSION_REVIEW"
        :"SHOPIFY_EVIDENCE_REVIEW_REQUIRED"

  };
}
