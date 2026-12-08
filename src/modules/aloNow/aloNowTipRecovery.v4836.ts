import {env} from "../../config/env.js";
import {getShopifyAccessToken} from "../../integrations/shopify/auth.js";

// ALO_NOW_V4836L_RECOVERY

type TipDraftIdentity = {
  draftId:string;
  reference:string;
  requestId:string;
  originalOrderId:string;
};

export function inspectTipDraftV4836(
  draft:any,
  expected:TipDraftIdentity
):{
  status:"PENDING"|"ORDER_FOUND";
  orderId:string|null;
}{
  if(
    !draft ||
    draft.id!==expected.draftId ||
    !Array.isArray(draft.customAttributes)
  ){
    throw new Error("TIP_DRAFT_NOT_VERIFIED");
  }

  const required=[
    ["alo_now_tip_reference",expected.reference],
    ["alo_now_tip_request_id",expected.requestId],
    ["alo_now_tip_original_order_id",expected.originalOrderId],
    ["alo_now_tip_purpose","POST_DELIVERY_TIP"]
  ];

  for(const [key,value] of required){
    const matches=draft.customAttributes.filter(
      (a:any)=>a?.key===key
    );

    if(matches.length!==1 || matches[0].value!==value){
      throw new Error("TIP_DRAFT_IDENTITY_MISMATCH");
    }
  }

  if(draft.customAttributes.some(
    (a:any)=>a?.key==="alo_now_request_id"
  )){
    throw new Error("TIP_NORMAL_ORDER_CONFLICT");
  }

  if(
    ["OPEN","INVOICE_SENT"].includes(draft.status) &&
    draft.order==null
  ){
    return {status:"PENDING",orderId:null};
  }

  const id=draft.order?.id;

  if(
    draft.status!=="COMPLETED" ||
    typeof id!=="string" ||
    !/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/.test(id) ||
    id===expected.originalOrderId
  ){
    throw new Error("TIP_DRAFT_REQUIRES_REVIEW");
  }

  return {status:"ORDER_FOUND",orderId:id};
}

export async function recoverTipOrderV4836(
  expected:TipDraftIdentity
){
  if(process.env.ALO_NOW_TIP_RECONCILIATION_READY!=="true"){
    throw new Error("TIP_RECOVERY_DISABLED");
  }

  if(!/^gid:\/\/shopify\/DraftOrder\/[1-9][0-9]*$/.test(expected.draftId)){
    throw new Error("TIP_DRAFT_ID_INVALID");
  }

  let shop=env.shopify.shop.trim();

  if(shop.startsWith("https://"))shop=shop.slice(8);

  while(shop.endsWith("/"))shop=shop.slice(0,-1);

  const domain=shop.endsWith(".myshopify.com")
    ?shop:shop+".myshopify.com";

  if(!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain)){
    throw new Error("TIP_SHOP_INVALID");
  }

  const version=env.shopify.apiVersion;

  if(!/^\d{4}-\d{2}$/.test(version)){
    throw new Error("TIP_API_VERSION_INVALID");
  }

  const token=await getShopifyAccessToken();

  const response=await fetch(
    `https://${domain}/admin/api/${version}/graphql.json`,
    {
      method:"POST",
      headers:{
        "Content-Type":"application/json",
        "X-Shopify-Access-Token":token
      },
      signal:AbortSignal.timeout(12000),
      body:JSON.stringify({
        query:`query RecoverAloTip($id:ID!){
          draftOrder(id:$id){
            id
            status
            customAttributes{key value}
            order{id}
          }
        }`,
        variables:{id:expected.draftId}
      })
    }
  );

  if(!response.ok){
    throw new Error("TIP_RECOVERY_PROVIDER_UNAVAILABLE");
  }

  const payload=await response.json();

  if(payload.errors?.length || !payload.data){
    throw new Error("TIP_RECOVERY_PROVIDER_ERROR");
  }

  return inspectTipDraftV4836(
    payload.data.draftOrder,
    expected
  );
}
