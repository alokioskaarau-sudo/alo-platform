import {
  getShopifyAccessToken
} from "../../integrations/shopify/auth.js";

import type {
  AssignmentOperation
} from "./catalogAgent.assignment.js";

import {

  createMetafieldInput,

  executorEnabled,

  type WriteEvidence

} from "./catalogAgent.executor.js";

const ENDPOINT =
  "https://alo-kiosk.myshopify.com/admin/api/2026-10/graphql.json";

async function request<T>(

  query: string,

  variables: Record<string,unknown>,

  beforeRequest?: () => Promise<void>

): Promise<T> {

  const token = await getShopifyAccessToken();

  if (!token) {

    throw Error("SHOPIFY_TOKEN_MISSING");

  }

  if (beforeRequest) {
    await beforeRequest();
  }

  const response = await fetch(ENDPOINT,{

    method:"POST",

    headers:{

      "Content-Type":"application/json",

      "X-Shopify-Access-Token":token

    },

    signal:AbortSignal.timeout(30000),

    body:JSON.stringify({
      query,variables
    })

  });

  const body = await response.json() as {

    data?: T;

    errors?: unknown[];

  };

  if (

    !response.ok

    || body.errors?.length

    || !body.data

  ) {

    throw Error(

      "SHOPIFY_EXECUTOR_REQUEST_FAILED:"+

      response.status

    );

  }

  return body.data;

}

export async function createSubcategoryMetafield(

  operation: AssignmentOperation,

  assertLockHeld: () => Promise<void>

): Promise<WriteEvidence> {

  if (!executorEnabled()) {

    throw Error("EXECUTOR_DISABLED");

  }

  const input = createMetafieldInput(operation);

  await assertLockHeld();

  if (!executorEnabled()) {

    throw Error("EXECUTOR_DISABLED");

  }

  // Intentionally no automatic mutation retry.

  const data = await request<{

    metafieldsSet: {

      metafields: WriteEvidence[];

      userErrors: {

        code?: string;

        message: string;

      }[];

    };

  }>(`

    mutation($fields:[MetafieldsSetInput!]!){

      metafieldsSet(metafields:$fields){

        metafields{

          value

          compareDigest

          updatedAt

        }

        userErrors{

          code

          message

        }

      }

    }

  `,{

    fields:[input]

  },async()=>{

    await assertLockHeld();

    if (!executorEnabled()) {
      throw Error("EXECUTOR_DISABLED_BEFORE_REQUEST");
    }

  });

  if (

    data.metafieldsSet.userErrors.length

    || data.metafieldsSet.metafields.length !== 1

  ) {

    throw Error(

      "SHOPIFY_METAFIELD_CREATION_REJECTED"

    );

  }

  return data.metafieldsSet.metafields[0];

}

export async function readSubcategoryEvidence(

  id: string

): Promise<WriteEvidence | null> {

  const data = await request<{

    product: {

      id: string;

      subcategory: WriteEvidence | null;

    } | null;

  }>(`

    query($id:ID!){

      product(id:$id){

        id

        subcategory:metafield(

          namespace:"alo"

          key:"now_subcategory"

        ){

          value

          compareDigest

          updatedAt

        }

      }

    }

  `,{id});

  if (data.product?.id !== id) {

    throw Error("SHOPIFY_PRODUCT_IDENTITY_CHANGED");

  }

  return data.product.subcategory;

}
