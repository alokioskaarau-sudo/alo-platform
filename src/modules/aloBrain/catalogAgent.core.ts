import { db } from "../../database/db.js";

import type {
  CoreRow
} from "./catalogAgent.adapter.js";

export async function readCatalogCore():
Promise<CoreRow[]> {

  const result = await db.query<CoreRow>(`

    SELECT

      id::text AS id,

      shopify_product_id,

      age_requirement,

      age_requirement_reviewed_at::text AS age_requirement_reviewed_at

    FROM products

    WHERE shopify_product_id IS NOT NULL

  `);

  if (!result.rows.length) {

    throw Error("EMPTY_PRODUCT_MASTER");

  }

  return result.rows;

}
