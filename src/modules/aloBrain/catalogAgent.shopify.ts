import {
  getShopifyAccessToken
} from "../../integrations/shopify/auth.js";

import type {
  ShopifyRow
} from "./catalogAgent.adapter.js";

const ENDPOINT =
  "https://alo-kiosk.myshopify.com/admin/api/2026-10/graphql.json";

type GraphResponse<T> = {

  data?: T;

  errors?: {
    message: string;
    extensions?: {
      code?: string;
    };
  }[];

};

type PageInfo = {

  hasNextPage: boolean;

  endCursor: string | null;

};

const sleep = (ms: number) =>
  new Promise<void>(
    resolve => setTimeout(resolve, ms)
  );

export async function readShopifyCatalog():
Promise<ShopifyRow[]> {

  const token = await getShopifyAccessToken();

  if (!token) {

    throw Error("SHOPIFY_TOKEN_MISSING");

  }

  async function gql<T>(
    query: string,
    variables: Record<string, unknown> = {}
  ): Promise<T> {

    for (
      let attempt = 0;
      attempt < 5;
      attempt++
    ) {

      const response = await fetch(ENDPOINT, {

        method: "POST",

        headers: {

          "Content-Type": "application/json",

          "X-Shopify-Access-Token": token

        },

        signal: AbortSignal.timeout(30000),

        body: JSON.stringify({
          query,
          variables
        })

      });

      const result =
        await response.json() as GraphResponse<T>;

      const throttled =
        response.status === 429 ||
        result.errors?.some(
          e => e.extensions?.code === "THROTTLED"
        );

      if (throttled) {

        await sleep(1500 * (attempt + 1));

        continue;

      }

      if (
        !response.ok ||
        result.errors?.length ||
        !result.data
      ) {

        throw Error(
          "SHOPIFY_CATALOG_QUERY_FAILED:" +
          response.status + ":" +
          JSON.stringify(
            result.errors ?? []
          ).slice(0, 500)
        );

      }

      return result.data;

    }

    throw Error("SHOPIFY_THROTTLE_LIMIT");

  }

  const publications = await gql<{

    publications: {

      nodes: {
        id: string;
        name: string;
      }[];

      pageInfo: {
        hasNextPage: boolean;
      };

    };

  }>(`
    query {
      publications(first:100) {
        nodes {
          id
          name
        }
        pageInfo {
          hasNextPage
        }
      }
    }
  `);

  if (
    publications.publications.pageInfo.hasNextPage
  ) {

    throw Error("PUBLICATION_PAGINATION_REQUIRED");

  }

  const online =
    publications.publications.nodes.filter(
      p => p.name === "Online Store"
    );

  if (online.length !== 1) {

    throw Error("ONLINE_STORE_NOT_UNIQUE");

  }

  const products: ShopifyRow[] = [];

  const seen = new Set<string>();

  let after: string | null = null;

  for (let page = 1; page <= 100; page++) {

    const data: {
      products: {
        nodes: ShopifyRow[];
        pageInfo: PageInfo;
      };
    } = await gql<{

      products: {

        nodes: ShopifyRow[];

        pageInfo: PageInfo;

      };

    }>(`
      query(
        $after:String,
        $publication:ID!
      ) {
        products(
          first:30,
          after:$after
        ) {
          nodes {

            id
            title
            handle
            vendor
            productType
            status
            totalInventory
            onlineStoreUrl
            updatedAt
            description
            tags

            featuredImage {
              url
            }

            age:metafield(
              namespace:"alo",
              key:"age_requirement"
            ) {
              value
            }

            subcategory:metafield(
              namespace:"alo",
              key:"now_subcategory"
            ) {
              value
            }

            publishedOnPublication(
              publicationId:$publication
            )

            collections(first:100) {

              nodes {
                handle
              }

              pageInfo {
                hasNextPage
              }

            }

          }

          pageInfo {
            hasNextPage
            endCursor
          }

        }
      }
    `, {

      after,

      publication: online[0].id

    });

    for (const product of data.products.nodes) {

      if (seen.has(product.id)) {

        throw Error("DUPLICATE_SHOPIFY_PRODUCT");

      }

      seen.add(product.id);

      products.push(product);

    }

    if (!data.products.pageInfo.hasNextPage) {

      if (!products.length) {

        throw Error("EMPTY_SHOPIFY_CATALOG");

      }

      return products;

    }

    const next: string | null = data.products.pageInfo.endCursor;

    if (!next || next === after) {

      throw Error("INVALID_SHOPIFY_CURSOR");

    }

    after = next;

    await sleep(500);

  }

  throw Error("SHOPIFY_PAGE_LIMIT");

}
