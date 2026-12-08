// ALO_V4815_SHARED_PAYMENT_EVIDENCE
// Read-only financial evidence.
// Callers must enforce access permissions.

import {
  db as paymentDbV4144
} from "../../database/db.js";

import {
  getShopifyOrderById as getPaymentOrderV4144
} from "../../integrations/shopify/orders.js";

export async function readAloNowPaymentEvidenceV4815(
  orderId:string
){
  const numeric=String(orderId??"")
    .trim()
    .replace(/^gid:\/\/shopify\/Order\//,"");

  if(!/^[1-9][0-9]*$/.test(numeric)){
    throw new Error("INVALID_SHOPIFY_ORDER_ID");
  }

  const gid=`gid://shopify/Order/${numeric}`;

  const payment=await paymentDbV4144.query(`
    SELECT
      p.phase,
      p.payment_method,
      r.archived_at
    FROM public.alo_now_payment_states p
    JOIN public.alo_now_order_requests r
      ON r.id=p.request_id
    WHERE p.shopify_order_id IN ($1,$2)
  `,[numeric,gid]);

  const order=await getPaymentOrderV4144(gid);

  if(!order || String(order.id)!==gid){
    return {
      found:false as const,
      verified:false,
      shopifyFinancialStatus:"UNKNOWN"
    };
  }

  // Read the authoritative Shopify financial state.
  // Never enable cash collection or mutate payments.

  const financial=order as {
    id?:string;
    cancelledAt?:string|null;
    displayFinancialStatus?:string;
    totalOutstandingSet?:{
      shopMoney?:{
        amount?:string;
        currencyCode?:string;
      }
    };
    totalRefundedSet?:{
      shopMoney?:{
        amount?:string;
        currencyCode?:string;
      }
    };
  };

  const outstanding=
    financial.totalOutstandingSet?.shopMoney;

  const refunded=
    financial.totalRefundedSet?.shopMoney;

  const zeroCHF=(value:unknown)=>{
    if(!value || typeof value!=="object")
      return false;

    const v=value as {
      amount?:string;
      currencyCode?:string;
    };

    return v.currencyCode==="CHF" &&
      typeof v.amount==="string" &&
      /^0(?:\.0{1,2})?$/.test(v.amount);
  };

  const state=payment.rows[0];

  const verified=
    payment.rowCount===1 &&
    state?.phase==="PAYMENT_CONFIRMED" &&
    state?.payment_method==="ONLINE" &&
    state?.archived_at===null &&
    financial.cancelledAt===null &&
    financial.displayFinancialStatus==="PAID" &&
    zeroCHF(outstanding) &&
    zeroCHF(refunded);


  return {
    found:true as const,
    verified,
    shopifyFinancialStatus:
      financial.displayFinancialStatus??"UNKNOWN"
  };
}
