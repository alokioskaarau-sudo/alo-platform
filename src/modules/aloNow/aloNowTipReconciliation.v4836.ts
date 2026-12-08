
// ALO NOW V4836F
// Authoritative Shopify financial evidence.

import {db} from "../../database/db.js";
import {env} from "../../config/env.js";

import {
  getShopifyAccessToken
} from "../../integrations/shopify/auth.js";

const UUID=
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function tipMoneyRappenV4836(
  value:unknown
):number|null{

  if(!value || typeof value!=="object")
    return null;

  const money=value as {
    amount?:unknown;
    currencyCode?:unknown
  };

  if(
    money.currencyCode!=="CHF" ||
    typeof money.amount!=="string" ||
    !/^(0|[1-9][0-9]{0,8})(\.[0-9]{1,2})?$/
      .test(money.amount)
  ){
    return null;
  }

  const [whole,fraction=""]=
    money.amount.split(".");

  const result=
    Number(whole)*100+
    Number(fraction.padEnd(2,"0"));

  return Number.isSafeInteger(result)
    ?result:null;
}

export function verifyTipEvidenceV4836(
  order:any,
  expected:{
    orderId:string;
    originalOrderId:string;
    requestId:string;
    reference:string;
    amountRappen:number
  }
){

  if(
    !order ||
    order.id!==expected.orderId ||
    order.id===expected.originalOrderId ||
    order.test!==false ||
    !Number.isSafeInteger(expected.amountRappen) ||
    expected.amountRappen<100 ||
    expected.amountRappen>10000
  ){
    throw new Error("TIP_ORDER_IDENTITY_INVALID");
  }

  const attrs=order.customAttributes;

  if(!Array.isArray(attrs)){
    throw new Error("TIP_ATTRIBUTES_MISSING");
  }

  for(const [key,value] of [
    ["alo_now_tip_reference",expected.reference],
    ["alo_now_tip_request_id",expected.requestId],
    ["alo_now_tip_original_order_id",
      expected.originalOrderId],
    ["alo_now_tip_purpose","POST_DELIVERY_TIP"]
  ]){

    const matches=attrs.filter(
      (a:any)=>a?.key===key
    );

    if(
      matches.length!==1 ||
      matches[0].value!==value
    ){
      throw new Error("TIP_ATTRIBUTE_MISMATCH");
    }
  }

  if(attrs.some(
    (a:any)=>a?.key==="alo_now_request_id"
  )){
    throw new Error("TIP_NORMAL_ORDER_CONFLICT");
  }

  const fields=[
    order.totalPriceSet,
    order.totalReceivedSet,
    order.totalRefundedSet,
    order.totalOutstandingSet
  ];

  const amounts=fields.map(field=>{

    const shop=tipMoneyRappenV4836(
      field?.shopMoney
    );

    const presentment=tipMoneyRappenV4836(
      field?.presentmentMoney
    );

    if(shop===null || shop!==presentment){
      throw new Error("TIP_CURRENCY_MISMATCH");
    }

    return shop;
  });

  const [
    total,
    received,
    refunded,
    outstanding
  ]=amounts;

  if(
    total!==expected.amountRappen ||
    received!==expected.amountRappen ||
    outstanding!==0 ||
    refunded<0 ||
    refunded>received
  ){
    throw new Error("TIP_AMOUNT_NOT_VERIFIED");
  }

  const transactions=order.transactions;

  if(!Array.isArray(transactions)){
    throw new Error("TIP_TRANSACTIONS_MISSING");
  }

  const successful=transactions.filter(
    (t:any)=>
      t?.status==="SUCCESS" &&
      ["SALE","CAPTURE"].includes(t.kind)
  );

  if(successful.length!==1){
    throw new Error("TIP_CAPTURE_REVIEW_REQUIRED");
  }

  const capture=successful[0];

  if(
    typeof capture.id!=="string" ||
    !/^gid:\/\/shopify\/OrderTransaction\/[1-9][0-9]*$/
      .test(capture.id) ||
    capture.test!==false ||
    typeof capture.gateway!=="string" ||
    !capture.gateway.trim() ||
    /manual|cash|bogus|test/i.test(capture.gateway) ||
    tipMoneyRappenV4836(
      capture.amountSet?.shopMoney
    )!==received ||
    tipMoneyRappenV4836(
      capture.amountSet?.presentmentMoney
    )!==received
  ){
    throw new Error("TIP_CAPTURE_INVALID");
  }

  const successfulRefunds=transactions.filter(
    (t:any)=>
      t?.kind==="REFUND" &&
      t?.status==="SUCCESS"
  );

  const confirmedRefunds=successfulRefunds.reduce(
    (sum:number,t:any)=>{

      const shop=tipMoneyRappenV4836(
        t.amountSet?.shopMoney
      );

      const presentment=tipMoneyRappenV4836(
        t.amountSet?.presentmentMoney
      );

      if(
        t.test!==false ||
        shop===null ||
        shop!==presentment
      ){
        throw new Error("TIP_REFUND_REVIEW");
      }

      return sum+shop;
    },
    0
  );

  if(confirmedRefunds!==refunded){
    throw new Error("TIP_REFUND_NOT_CONFIRMED");
  }

  const status=
    refunded===received
      ?"REFUNDED"
      :refunded>0
        ?"PARTIALLY_REFUNDED"
        :"PAID";

  if(order.displayFinancialStatus!==status){
    throw new Error("TIP_FINANCIAL_STATUS_MISMATCH");
  }

  if(order.cancelledAt && status!=="REFUNDED"){
    throw new Error("TIP_CANCELLATION_REVIEW");
  }

  return {
    status,
    amountRappen:received,
    refundedRappen:refunded,
    balanceRappen:received-refunded,
    captureReference:capture.id
  };
}

export async function reconcileTipPaymentV4836(
  reference:string,
  shopifyOrderId:string
){

  if(
    !UUID.test(reference) ||
    !/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/
      .test(shopifyOrderId)
  ){
    throw new Error("INVALID_TIP_REFERENCE");
  }

  const stored=await db.query(`
    SELECT
      request_id::text,
      original_order_id,
      checkout_reference::text,
      draft_order_id,
      tip_shopify_order_id,
      capture_reference,
      amount_rappen,
      refunded_rappen,
      payment_status
    FROM alo_now_tip_payments_v4836
    WHERE checkout_reference=$1::uuid
  `,[reference]);

  if(stored.rows.length!==1){
    throw new Error("TIP_RESERVATION_NOT_FOUND");
  }

  const row=stored.rows[0];

  if(
    !/^gid:\/\/shopify\/DraftOrder\/[1-9][0-9]*$/
      .test(String(row.draft_order_id??"")) ||
    (
      row.tip_shopify_order_id &&
      row.tip_shopify_order_id!==shopifyOrderId
    ) ||
    ![
      "CHECKOUT_READY",
      "CREATE_UNCERTAIN",
      "PAID",
      "PARTIALLY_REFUNDED",
      "REFUNDED"
    ].includes(row.payment_status)
  ){
    throw new Error("TIP_RESERVATION_REVIEW");
  }

  const shop=env.shopify.shop
    .replace(/^https?:\/\//,"")
    .replace(/\/$/,"");

  const domain=shop.endsWith(".myshopify.com")
    ?shop:shop+".myshopify.com";

  const version=env.shopify.apiVersion;

  if(
    !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/
      .test(domain) ||
    !/^\d{4}-\d{2}$/.test(version)
  ){
    throw new Error("TIP_SHOP_CONFIGURATION_INVALID");
  }

  const token=await getShopifyAccessToken();

  const money=`
    shopMoney{amount currencyCode}
    presentmentMoney{amount currencyCode}
  `;

  const response=await fetch(
    `https://${domain}/admin/api/${version}/graphql.json`,
    {
      method:"POST",
      headers:{
        "Content-Type":"application/json",
        "X-Shopify-Access-Token":token
      },
      signal:AbortSignal.timeout(15000),
      body:JSON.stringify({
        query:`
          query VerifyAloTipV4836(
            $draft:ID!,
            $order:ID!
          ){
            draftOrder(id:$draft){
              id
              status
              order{id}
              customAttributes{key value}
            }

            order(id:$order){
              id
              test
              cancelledAt
              displayFinancialStatus
              customAttributes{key value}
              totalPriceSet{${money}}
              totalReceivedSet{${money}}
              totalRefundedSet{${money}}
              totalOutstandingSet{${money}}

              transactions{
                id
                kind
                status
                gateway
                test
                amountSet{${money}}
              }
            }
          }
        `,
        variables:{
          draft:row.draft_order_id,
          order:shopifyOrderId
        }
      })
    }
  );

  if(!response.ok){
    throw new Error("TIP_PROVIDER_UNAVAILABLE");
  }

  const payload=await response.json();

  if(payload.errors?.length || !payload.data){
    throw new Error("TIP_PROVIDER_QUERY_FAILED");
  }

  const draft=payload.data.draftOrder;

  if(
    draft?.id!==row.draft_order_id ||
    draft?.status!=="COMPLETED" ||
    draft?.order?.id!==shopifyOrderId
  ){
    throw new Error("TIP_DRAFT_ORDER_MISMATCH");
  }

  const draftRefs=Array.isArray(
    draft.customAttributes
  )
    ?draft.customAttributes.filter(
      (a:any)=>a?.key==="alo_now_tip_reference"
    )
    :[];

  if(
    draftRefs.length!==1 ||
    draftRefs[0].value!==reference
  ){
    throw new Error("TIP_DRAFT_REFERENCE_MISMATCH");
  }

  const evidence=verifyTipEvidenceV4836(
    payload.data.order,
    {
      orderId:shopifyOrderId,
      originalOrderId:row.original_order_id,
      requestId:row.request_id,
      reference,
      amountRappen:Number(row.amount_rappen)
    }
  );

  const updated=await db.query(`
    UPDATE alo_now_tip_payments_v4836
    SET tip_shopify_order_id=$2,
        capture_reference=$3,
        payment_status=$4,
        refunded_rappen=$5,
        paid_at=COALESCE(paid_at,NOW()),
        updated_at=NOW()
    WHERE checkout_reference=$1::uuid
      AND draft_order_id=$6
      AND amount_rappen=$7
      AND refunded_rappen<=$5
      AND (
        tip_shopify_order_id IS NULL
        OR tip_shopify_order_id=$2
      )
      AND (
        capture_reference IS NULL
        OR capture_reference=$3
      )
      AND payment_status IN (
        'CHECKOUT_READY',
        'CREATE_UNCERTAIN',
        'PAID',
        'PARTIALLY_REFUNDED',
        'REFUNDED'
      )
    RETURNING driver_user_id::text
  `,[
    reference,
    shopifyOrderId,
    evidence.captureReference,
    evidence.status,
    evidence.refundedRappen,
    row.draft_order_id,
    evidence.amountRappen
  ]);

  if(updated.rows.length!==1){
    throw new Error("TIP_RECONCILIATION_CONFLICT");
  }

  return {
    ok:true,
    ...evidence,
    driverUserId:
      updated.rows[0].driver_user_id
  };
}
