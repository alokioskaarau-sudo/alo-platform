import { db } from "../../database/db.js";

import type {
  CatalogMemory
} from "./catalogAgent.correction.js";

type MemoryRow = {

  shopify_product_id: string;

  product_title: string;

  assigned_subcategory: string;

  assigned_collection: string;

  origin: CatalogMemory["origin"];

  verification_state: string;

  last_compare_digest: string | null;

};

export async function readCatalogMemory():
Promise<CatalogMemory[]> {

  const result = await db.query<MemoryRow>(`

    SELECT

      shopify_product_id,

      product_title,

      assigned_subcategory,

      assigned_collection,

      origin,

      verification_state,

      last_compare_digest

    FROM alo_brain_catalog_memory

    ORDER BY shopify_product_id

  `);

  return result.rows.map(row => ({

    shopifyProductId:
      row.shopify_product_id,

    productTitle:
      row.product_title,

    assignedSubcategory:
      row.assigned_subcategory,

    assignedCollection:
      row.assigned_collection,

    origin: row.origin,

    verificationState:
      row.verification_state,

    compareDigest:
      row.last_compare_digest

  }));

}
