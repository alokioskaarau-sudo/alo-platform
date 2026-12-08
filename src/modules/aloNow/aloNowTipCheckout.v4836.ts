
// ALO NOW V4836E
// Isolated post-delivery tip checkout.
// Not exposed to production customer routes yet.

import {randomUUID,createHash} from "node:crypto";
import {db} from "../../database/db.js";
import {env} from "../../config/env.js";
import {
  getShopifyAccessToken
} from "../../integrations/shopify/auth.js";

const UUID=
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const ORDER=
  /^gid:\/\/shopify\/Order\/[1-9][0-9]*$/;

const DRAFT=
  /^gid:\/\/shopify\/DraftOrder\/[1-9][0-9]*$/;

export function validTipAmountV4836(
  value:unknown
):value is number{

  return typeof value==="number" &&
    Number.isSafeInteger(value) &&
    value>=100 &&
    value<=10000;
}

export function buildTipDraftV4836(input:{
  requestId:string;
  originalOrderId:string;
  reference:string;
  amountRappen:number;
  taxable:boolean;
}){

  if(
    !UUID.test(input.requestId) ||
    !UUID.test(input.reference) ||
    !ORDER.test(input.originalOrderId) ||
    !validTipAmountV4836(input.amountRappen) ||
    typeof input.taxable!=="boolean"
  ){
    throw new Error("INVALID_TIP_DRAFT_INPUT");
  }

  const amount=
    (input.amountRappen/100).toFixed(2);

  return {
    presentmentCurrencyCode:"CHF",
    acceptAutomaticDiscounts:false,
    allowDiscountCodesInCheckout:false,

    lineItems:[{
      title:"ALO NOW - Fahrer-Trinkgeld",
      quantity:1,
      originalUnitPriceWithCurrency:{
        amount,
        currencyCode:"CHF"
      },
      requiresShipping:false,
      taxable:input.taxable
    }],

    customAttributes:[
      {
        key:"alo_now_tip_reference",
        value:input.reference
      },
      {
        key:"alo_now_tip_request_id",
        value:input.requestId
      },
      {
        key:"alo_now_tip_original_order_id",
        value:input.originalOrderId
      },
      {
        key:"alo_now_tip_purpose",
        value:"POST_DELIVERY_TIP"
      }
    ],

    tags:["ALO_NOW_TIP_V4836"],

    note:"Freiwilliges Trinkgeld nach Zustellung"
  };
}

export function safeTipUrlV4836(
  value:unknown,
  shopDomain:string
):string|null{

  if(typeof value!=="string")return null;

  try{

    const url=new URL(value);

    if(
      url.protocol!=="https:" ||
      url.username ||
      url.password ||
      url.port
    )return null;

    const host=url.hostname.toLowerCase();

    const allowed=new Set([
      shopDomain.toLowerCase(),
      "alokiosk.ch",
      "www.alokiosk.ch",
      "checkout.shopify.com",
      "shop.app"
    ]);

    if(!allowed.has(host))return null;

    return url.toString();

  }catch{
    return null;
  }
}

export async function reserveAndCreateTipV4836(
  requestId:string,
  statusToken:string,
  amountRappen:number
){

  // Independent release switch.
  // Do not enable until reconciliation is ready.

  if(
    process.env.ALO_NOW_TIP_CHECKOUT_ENABLED!=="true" ||
    process.env.ALO_NOW_TIP_RECONCILIATION_READY!=="true" ||
    process.env.ALO_NOW_REQUESTS_ENABLED!=="true"
  ){
    throw new Error("TIP_CHECKOUT_DISABLED");
  }

  if(
    !UUID.test(requestId) ||
    !/^[A-Za-z0-9_-]{43}$/.test(statusToken) ||
    !validTipAmountV4836(amountRappen)
  ){
    throw new Error("INVALID_TIP_REQUEST");
  }

  // Tax policy must be explicitly configured.
  const taxPolicy=process.env.ALO_NOW_TIP_TAXABLE;

  if(
    taxPolicy!=="true" &&
    taxPolicy!=="false"
  ){
    throw new Error("TIP_TAX_POLICY_REQUIRED");
  }

  const shop=env.shopify.shop
    .replace(/^https?:\/\//,"")
    .replace(/\/$/,"");

  const domain=shop.endsWith(".myshopify.com")
    ?shop
    :shop+".myshopify.com";

  if(
    !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/
      .test(domain)
  ){
    throw new Error("INVALID_SHOPIFY_DOMAIN");
  }

  const apiVersion=env.shopify.apiVersion;

  if(!/^\d{4}-\d{2}$/.test(apiVersion)){
    throw new Error("INVALID_SHOPIFY_API_VERSION");
  }

  const digest=createHash("sha256")
    .update(statusToken)
    .digest("hex");

  const reference=randomUUID();

  // Atomic reservation.
  // Never accept a driver ID from the client.

  const reserved=await db.query(`
    INSERT INTO alo_now_tip_payments_v4836 (
      request_id,
      delivery_id,
      original_order_id,
      driver_user_id,
      workspace,
      checkout_reference,
      amount_rappen,
      payment_status
    )
    SELECT
      r.id,
      d.id,
      d.shopify_order_id,
      d.assigned_driver_user_id,
      d.fulfillment_workspace,
      $3::uuid,
      $4::integer,
      'RESERVED'
    FROM alo_now_order_requests r
    JOIN alo_now_payment_states p
      ON p.request_id=r.id
    JOIN alo_now_deliveries d
      ON d.shopify_order_id=p.shopify_order_id
    JOIN order_fulfillment_workflow w
      ON w.shopify_order_id=d.shopify_order_id
    WHERE r.id=$1::uuid
      AND r.customer_status_token_hash=$2
      AND r.workspace=d.fulfillment_workspace
      AND r.workspace IN ('AARAU','OLTEN')
      AND p.phase='PAYMENT_CONFIRMED'
      AND p.payment_method='ONLINE'
      AND d.delivery_status='DELIVERED'
      AND d.delivered_at>
        NOW()-INTERVAL '7 days'
      AND d.delivered_at<=NOW()
      AND d.cancelled_at IS NULL
      AND d.assigned_driver_user_id IS NOT NULL
      AND w.pack_status='COMPLETED'
      AND (
        r.archived_at IS NULL
        OR r.archive_reason='ADMIN_CLOSED'
      )
      AND (
        SELECT COUNT(*)
        FROM alo_now_payment_states ps
        WHERE ps.request_id=r.id
      )=1
    ON CONFLICT DO NOTHING
    RETURNING original_order_id,
      checkout_reference::text
  `,[requestId,digest,reference,amountRappen]);

  if(reserved.rows.length!==1){
    throw new Error(
      "TIP_ALREADY_EXISTS_OR_NOT_ELIGIBLE"
    );
  }

  const row=reserved.rows[0];

  let knownDraftId:string|null=null;

  try{

    const input=buildTipDraftV4836({
      requestId,
      originalOrderId:String(row.original_order_id),
      reference,
      amountRappen,
      taxable:taxPolicy==="true"
    });

    const accessToken=
      await getShopifyAccessToken();

    const response=await fetch(
      `https://${domain}/admin/api/${apiVersion}/graphql.json`,
      {
        method:"POST",
        headers:{
          "Content-Type":"application/json",
          "X-Shopify-Access-Token":accessToken
        },
        signal:AbortSignal.timeout(15000),
        body:JSON.stringify({
          query:`
            mutation AloTipV4836(
              $input:DraftOrderInput!
            ){
              draftOrderCreate(input:$input){
                draftOrder{
                  id
                  invoiceUrl
                  customAttributes{key value}
                  totalPriceSet{
                    shopMoney{amount currencyCode}
                    presentmentMoney{
                      amount currencyCode
                    }
                  }
                }
                userErrors{field message}
              }
            }
          `,
          variables:{input}
        })
      }
    );

    if(!response.ok){
      throw new Error("TIP_PROVIDER_HTTP");
    }

    const payload=await response.json();

    const result=
      payload?.data?.draftOrderCreate;

    const draft=result?.draftOrder;

    if(
      typeof draft?.id==="string" &&
      DRAFT.test(draft.id)
    ){
      knownDraftId=draft.id;
    }

    if(
      payload.errors?.length ||
      !Array.isArray(result?.userErrors) ||
      result.userErrors.length!==0 ||
      !knownDraftId ||
      !Array.isArray(draft.customAttributes)
    ){
      throw new Error("TIP_DRAFT_REVIEW");
    }

    for(const expected of input.customAttributes){

      const matches=draft.customAttributes.filter(
        (a:any)=>a.key===expected.key
      );

      if(
        matches.length!==1 ||
        matches[0].value!==expected.value
      ){
        throw new Error("TIP_IDENTITY_MISMATCH");
      }
    }

    const expectedAmount=
      (amountRappen/100).toFixed(2);

    for(const money of [
      draft.totalPriceSet?.shopMoney,
      draft.totalPriceSet?.presentmentMoney
    ]){

      if(
        money?.currencyCode!=="CHF" ||
        typeof money.amount!=="string" ||
        !/^[0-9]+(\.[0-9]{1,2})?$/
          .test(money.amount) ||
        Number(money.amount)!==Number(expectedAmount)
      ){
        throw new Error("TIP_TOTAL_MISMATCH");
      }
    }

    const checkoutUrl=safeTipUrlV4836(
      draft.invoiceUrl,
      domain
    );

    if(!checkoutUrl){
      throw new Error("TIP_CHECKOUT_URL_REVIEW");
    }

    const saved=await db.query(`
      UPDATE alo_now_tip_payments_v4836
      SET draft_order_id=$2,
          checkout_url=$3,
          payment_status='CHECKOUT_READY',
          updated_at=NOW()
      WHERE checkout_reference=$1::uuid
        AND payment_status='RESERVED'
      RETURNING request_id
    `,[reference,knownDraftId,checkoutUrl]);

    if(saved.rows.length!==1){
      throw new Error("TIP_CHECKOUT_SAVE_CONFLICT");
    }

    return {
      ok:true,
      currency:"CHF",
      paymentStatus:"AWAITING_PAYMENT",
      checkoutAvailable:false,
      amountRappen,
      checkoutUrl
    };

  }catch{

    // Never automatically create a second draft
    // after an uncertain result.

    await db.query(`
      UPDATE alo_now_tip_payments_v4836
      SET payment_status='CREATE_UNCERTAIN',
          draft_order_id=COALESCE(
            draft_order_id,$2
          ),
          updated_at=NOW()
      WHERE checkout_reference=$1::uuid
        AND payment_status='RESERVED'
    `,[reference,knownDraftId]);

    return {
      ok:true,
      currency:"CHF",
      paymentStatus:"PAYMENT_REVIEW",
      checkoutAvailable:false,
      amountRappen
    };
  }
}
