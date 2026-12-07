import axios from "axios";
import { env } from "../../config/env.js";
import { getShopifyAccessToken } from "./auth.js";

function getShopDomain(): string {
  const shop = env.shopify.shop
    .replace(/^https?:\/\//, "")
    .replace(/\.myshopify\.com$/, "")
    .replace(/\/$/, "");

  return `${shop}.myshopify.com`;
}


// ============================================================
// SHOPIFY ORDER FIELDS
// ============================================================

const ORDER_FIELDS = `
  id
  name
  createdAt
  displayFinancialStatus
  displayFulfillmentStatus
  cancelledAt
  closedAt
  email

  subtotalPriceSet {
    shopMoney {
      amount
      currencyCode
    }
  }


  noteAttributes: customAttributes {
    name: key
    value
  }

  discountCodes

  totalOutstandingSet {
    shopMoney {
      amount
      currencyCode
    }
  }

  totalRefundedSet {
    shopMoney {
      amount
      currencyCode
    }
  }

  totalDiscountsSet {
    shopMoney {
      amount
      currencyCode
    }
  }

  totalShippingPriceSet {
    shopMoney {
      amount
      currencyCode
    }
  }

  totalTaxSet {
    shopMoney {
      amount
      currencyCode
    }
  }

  totalPriceSet {
    shopMoney {
      amount
      currencyCode
    }
  }

  billingAddress {
    firstName
    lastName
    company
    address1
    address2
    zip
    city
    province
    provinceCode
    country
    countryCodeV2
    phone
  }

  shippingAddress {
    firstName
    lastName
    company
    address1
    address2
    zip
    city
    province
    provinceCode
    country
    countryCodeV2
    phone
  }

  fulfillmentOrders(first: 20) {
    edges {
      node {
        id
        status

        lineItems(first: 100) {
          nodes {
            totalQuantity
            remainingQuantity
          }
        }

        deliveryMethod {
          methodType
          presentedName
        }
      }
    }
  }

  lineItems(first: 50) {
        pageInfo { hasNextPage }

    edges {
      node {
        id
        name
        quantity
        sku

        originalUnitPriceSet {
          shopMoney {
            amount
            currencyCode
          }
        }

        discountedUnitPriceSet {
          shopMoney {
            amount
            currencyCode
          }
        }

        totalDiscountSet {
          shopMoney {
            amount
            currencyCode
          }
        }

        weight {
          value
          unit
        }

        variant {
          id
          title
          image {
            url
            altText
          }
          product {
            id
            title
            ageRequirement: metafield(
              namespace: "alo"
              key: "age_requirement"
            ) {
              value
            }
            featuredImage {
              url
              altText
            }
          }
          inventoryItem {
            id
          }
        }
      }
    }
  }
`;


// ============================================================
// SHOPIFY GRAPHQL
// ============================================================

async function shopifyGraphQL(
  query: string,
  variables: Record<string, unknown>
) {
  const token =
    await getShopifyAccessToken();

  const shopDomain =
    getShopDomain();

  const response =
    await axios.post(
      `https://${shopDomain}/admin/api/${env.shopify.apiVersion}/graphql.json`,
      {
        query,
        variables,
      },
      {
        headers: {
          "Content-Type":
            "application/json",

          "X-Shopify-Access-Token":
            token,
        },

        timeout: 15000,

        validateStatus:
          () => true,
      }
    );

  if (response.status >= 400) {
    console.error(
      "Shopify HTTP Error:",
      response.status
    );

    throw new Error(
      `Shopify request failed (${response.status})`
    );
  }

  if (response.data?.errors) {
    console.error(
      "Shopify GraphQL Errors:",
      JSON.stringify(
        response.data.errors,
        null,
        2
      )
    );

    throw new Error(
      "Shopify GraphQL request failed"
    );
  }

  return response.data?.data;
}


// ============================================================
// LETZTE SHOPIFY BESTELLUNGEN
// ============================================================

export async function getLatestShopifyOrders(
  limit = 5
) {
  const query = `
    query GetLatestOrders(
      $first: Int!
    ) {
      orders(
        first: $first
        reverse: true
        sortKey: CREATED_AT
      ) {
        edges {
          node {
            ${ORDER_FIELDS}
          }
        }
      }
    }
  `;

  const data =
    await shopifyGraphQL(
      query,
      {
        first: limit,
      }
    );

  return (
    data?.orders?.edges ?? []
  ).map(
    (edge: any) =>
      edge.node
  );
}



// ============================================================
// SHOPIFY BESTELLUNGEN NACH IDS
//
// Staff-Bestellmanager:
// Lädt den aktuellen Shopify-Status mehrerer bereits bekannter
// Orders in EINEM GraphQL-Request.
//
// Bewusst schlanke Felder:
// Die Listenansicht braucht keine Adressen, Positionen oder
// Fulfillment-Details. Dadurch bleibt der Sync schnell.
// ============================================================

export type ShopifyOrderStatusSnapshot = {
  id: string;
  name: string;
  createdAt: string;
  displayFinancialStatus: string;
  displayFulfillmentStatus: string;
  cancelledAt: string | null;
  closedAt: string | null;
  fulfillmentOrders: {
    nodes: Array<{
      id: string;
      status: string;
      lineItems: {
        nodes: Array<{
          totalQuantity: number;
          remainingQuantity: number;
        }>;
      };
    }>;
  };
};

export async function getShopifyOrdersByIds(
  orderIds: string[]
): Promise<ShopifyOrderStatusSnapshot[]> {

  const ids = [
    ...new Set(
      orderIds
        .map((id) => String(id || "").trim())
        .filter(Boolean)
        .map((id) =>
          id.startsWith("gid://shopify/Order/")
            ? id
            : `gid://shopify/Order/${id}`
        )
    ),
  ];

  if (ids.length === 0) {
    return [];
  }

  /*
   * Shopify GraphQL unterstützt nodes(ids: ...).
   *
   * Wir teilen bewusst in kleine Batches auf:
   * - robuste Request-Größe
   * - kein N+1 pro Bestellung
   * - Staff-Liste kann trotzdem hunderte Orders enthalten
   */
  const BATCH_SIZE = 50;

  const orders: ShopifyOrderStatusSnapshot[] = [];

  for (
    let offset = 0;
    offset < ids.length;
    offset += BATCH_SIZE
  ) {
    const batch = ids.slice(
      offset,
      offset + BATCH_SIZE
    );

    const query = `
      query GetOrdersByIds(
        $ids: [ID!]!
      ) {
        nodes(ids: $ids) {
          ... on Order {
            id
            name
            createdAt
            displayFinancialStatus
            displayFulfillmentStatus
            cancelledAt
            closedAt
            fulfillmentOrders(first: 50) {
              nodes {
                id
                status
                lineItems(first: 100) {
                  nodes {
                    totalQuantity
                    remainingQuantity
                  }
                }
              }
            }
          }
        }
      }
    `;

    const data =
      await shopifyGraphQL(
        query,
        {
          ids: batch,
        }
      );

    for (const node of data?.nodes ?? []) {
      if (!node?.id) {
        continue;
      }

      orders.push(
        node as ShopifyOrderStatusSnapshot
      );
    }
  }

  return orders;
}


// ============================================================
// SHOPIFY BESTELLUNG NACH ID
// ============================================================

export async function getShopifyOrderById(
  orderId: string
) {
  const normalizedId =
    orderId.startsWith(
      "gid://shopify/Order/"
    )
      ? orderId
      : `gid://shopify/Order/${orderId}`;

  const query = `
    query GetOrder(
      $id: ID!
    ) {
      order(id: $id) {
        ${ORDER_FIELDS}
      }
    }
  `;

  const data =
    await shopifyGraphQL(
      query,
      {
        id: normalizedId,
      }
    );

  return data?.order ?? null;
}


// ALO_NOW_V4341_CANCEL_PAID
// Shopify remains the authoritative cancellation provider.
// Never delete the accounting order.

export async function readShopifyCancellationV4341(
  orderId:string
){

  if(!/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/.test(orderId)){
    throw new Error("INVALID_SHOPIFY_ORDER_ID");
  }

  const data=await shopifyGraphQL(`
    query AloCancellationStatus($id:ID!){
      order(id:$id){
        id
        cancelledAt
        fulfillments(first:50){
          id
          status
        }
        totalReceivedSet{
          shopMoney{amount currencyCode}
        }
        displayFinancialStatus
        displayFulfillmentStatus
        totalPriceSet{
          shopMoney{amount currencyCode}
        }
        totalRefundedSet{
          shopMoney{amount currencyCode}
        }
        totalOutstandingSet{
          shopMoney{amount currencyCode}
        }
      }
    }
  `,{id:orderId});

  const order=data?.order;

  if(!order || order.id!==orderId){
    throw new Error("SHOPIFY_ORDER_NOT_FOUND");
  }

  return order;

}

export async function cancelPaidShopifyOrderV4341(
  orderId:string
){

  // ALO_NOW_V4351_ZERO_CANCEL

  let before=await readShopifyCancellationV4341(
    orderId
  );

  if(before.cancelledAt){

    return {
      ok:true,
      alreadyCancelled:true,
      order:before
    };

  }


  const totalMoney=before.totalPriceSet?.shopMoney;
  const receivedMoney=before.totalReceivedSet?.shopMoney;

  if(
    totalMoney?.currencyCode!=="CHF" ||
    receivedMoney?.currencyCode!=="CHF" ||
    !/^\d+(\.\d{1,2})?$/.test(
      String(totalMoney?.amount??"")
    ) ||
    !/^\d+(\.\d{1,2})?$/.test(
      String(receivedMoney?.amount??"")
    )
  ){
    throw new Error("SHOPIFY_AMOUNT_REVIEW_REQUIRED");
  }

  const zeroPayment=
    Number(totalMoney.amount)===0 &&
    Number(receivedMoney.amount)===0;

  if(before.displayFinancialStatus!=="PAID"){
    throw new Error("SHOPIFY_PAYMENT_REVIEW_REQUIRED");
  }

  const wasFulfilled=
    before.displayFulfillmentStatus==="FULFILLED";

  if(before.displayFulfillmentStatus!=="UNFULFILLED"){

    if(!zeroPayment || !wasFulfilled){

      throw new Error(
        "FULFILLED_ORDER_REQUIRES_RETURN_REVIEW"
      );

    }

    const allowedZeroOrders=[
      "gid://shopify/Order/6602137206868",
      "gid://shopify/Order/6601860710484",
      "gid://shopify/Order/6600830484564",
      "gid://shopify/Order/6594317385812"
    ];

    if(!allowedZeroOrders.includes(orderId)){

      throw new Error(
        "COMPLETED_ZERO_ORDER_REVIEW_REQUIRED"
      );

    }

    const fulfillments=Array.isArray(before.fulfillments)
      ?before.fulfillments
      :[];

    const active=fulfillments.filter(
      (f:any)=>f.status==="SUCCESS"
    );

    if(
      active.length===0 ||
      fulfillments.length>=50 ||
      fulfillments.some(
        (f:any)=>!["SUCCESS","CANCELLED"].includes(f.status)
      )
    ){
      throw new Error("FULFILLMENT_REVIEW_REQUIRED");
    }

    for(const fulfillment of active){

      const result=await shopifyGraphQL(`
        mutation AloCancelZeroFulfillment($id:ID!){
          fulfillmentCancel(id:$id){
            fulfillment{id status}
            userErrors{field message}
          }
        }
      `,{id:fulfillment.id});

      const cancelled=result?.fulfillmentCancel;

      if(
        !cancelled ||
        cancelled.userErrors?.length ||
        cancelled.fulfillment?.status!=="CANCELLED"
      ){

        throw new Error(
          "SHOPIFY_FULFILLMENT_CANCEL_FAILED"
        );

      }

    }

    before=await readShopifyCancellationV4341(orderId);

    if(before.displayFulfillmentStatus!=="UNFULFILLED"){
      throw new Error("FULFILLMENT_CANCEL_PENDING");
    }

  }

  // Never automatically restock the previously
  // completed test orders, including retries.

  const completedTestOrders=[
    "gid://shopify/Order/6602137206868",
    "gid://shopify/Order/6601860710484",
    "gid://shopify/Order/6600830484564",
    "gid://shopify/Order/6594317385812"
  ];

  const restock=
    !wasFulfilled &&
    !completedTestOrders.includes(orderId);


  if(
    before.displayFinancialStatus!=="PAID"
  ){

    throw new Error(
      "SHOPIFY_PAYMENT_REVIEW_REQUIRED"
    );

  }

  const data=await shopifyGraphQL(`
    mutation AloCancelPaidOrder($id:ID!,$refund:Boolean!,$restock:Boolean!){
      orderCancel(
        orderId:$id
        reason:OTHER
        refundMethod:{
          originalPaymentMethodsRefund:$refund
        }
        restock:$restock
        notifyCustomer:true
        staffNote:"ALO NOW: cancelled by authorized staff"
      ){
        job{id done}
        orderCancelUserErrors{
          field message code
        }
      }
    }
  `,{
    id:orderId,
    refund:!zeroPayment,
    restock
  });

  const result=data?.orderCancel;

  if(
    !result ||
    result.orderCancelUserErrors?.length
  ){

    throw new Error(
      "SHOPIFY_CANCEL_REJECTED: "+
      JSON.stringify(
        result?.orderCancelUserErrors??[]
      )
    );

  }

  // Shopify cancellation is asynchronous.
  // Do not claim success before it is confirmed.

  for(let attempt=0;attempt<8;attempt++){

    const current=
      await readShopifyCancellationV4341(
        orderId
      );

    if(current.cancelledAt){

      return {
        ok:true,
        alreadyCancelled:false,
        order:current
      };

    }

    await new Promise(
      resolve=>setTimeout(resolve,750)
    );

  }

  return {

    ok:false,

    alreadyCancelled:false,

    pending:true,

    jobId:result.job?.id??null

  };

}
