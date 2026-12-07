import {
  getShopifyAccessToken
} from "../../integrations/shopify/auth.js";

import {
  readCatalogCore
} from "./catalogAgent.core.js";

import type {

  ShopifyRow

} from "./catalogAgent.adapter.js";

import {
  evaluateAssignment
} from "./catalogAgent.assignment.js";

import {
  readCatalogMemory
} from "./catalogAgent.memory.js";

import type {
  ExecutionJob
} from "./catalogAgent.executor.js";

const ENDPOINT =
  "https://alo-kiosk.myshopify.com/admin/api/2026-10/graphql.json";

export async function revalidateAssignment(
  job:ExecutionJob
) {

  const token=await getShopifyAccessToken();

  if(!token){

    throw Error("SHOPIFY_TOKEN_MISSING");

  }

  async function gql<T>(

    query:string,

    variables:Record<string,unknown>={}

  ):Promise<T>{

    const response=await fetch(ENDPOINT,{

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

    const result=await response.json() as {

      data?:T;

      errors?:unknown[];

    };

    if(

      !response.ok

      || result.errors?.length

      || !result.data

    ){

      throw Error("FRESH_PRODUCT_QUERY_FAILED");

    }

    return result.data;

  }

  const pubs=await gql<{

    publications:{

      nodes:{id:string;name:string}[];

      pageInfo:{hasNextPage:boolean};

    };

  }>(`

    query{

      publications(first:100){

        nodes{id name}

        pageInfo{hasNextPage}

      }

    }

  `);

  const online=pubs.publications.nodes.filter(

    p=>p.name==="Online Store"

  );

  if(

    online.length!==1

    || pubs.publications.pageInfo.hasNextPage

  ){

    throw Error("ONLINE_PUBLICATION_NOT_VERIFIED");

  }

  const data=await gql<{

    product:ShopifyRow|null;

  }>(`

    query($id:ID!,$publication:ID!){

      product(id:$id){

        id
        title
        handle
        vendor
        productType
        status
        totalInventory
        updatedAt
        description
        tags

        featuredImage{url}

        age:metafield(

          namespace:"alo"

          key:"age_requirement"

        ){value}

        subcategory:metafield(

          namespace:"alo"

          key:"now_subcategory"

        ){value}

        publishedOnPublication(

          publicationId:$publication

        )

        collections(first:100){

          nodes{handle}

          pageInfo{hasNextPage}

        }

      }

    }

  `,{

    id:job.operation.id,

    publication:online[0].id

  });

  if(data.product?.id!==job.operation.id){

    return null;

  }

  const core = await readCatalogCore();

  const memory=await readCatalogMemory();

  return evaluateAssignment(

    data.product,

    core,

    memory

  ).operation;

}
