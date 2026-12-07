import {
  db
} from "../../database/db.js";

import type {
  InventorySourceRow
} from "./catalogAgent.inventory.js";

export async function readCatalogInventory(
  coreIds: Array<string | number>
): Promise<InventorySourceRow[]> {

  const ids = Array.from(
    new Set(
      coreIds
        .map(id => String(id).trim())
        .filter(id => /^\d+$/.test(id))
    )
  );

  if (ids.length === 0) {
    return [];
  }

  // Read existing snapshots without modifying
  // the product or inventory database.

  const result =
    await db.query<InventorySourceRow>(`

      SELECT

        product_id::text AS product_id,

        store_id,

        exact_quantity,

        updated_at

      FROM product_stock_snapshots

      WHERE product_id::text = ANY($1::text[])

      AND LOWER(TRIM(store_id)) IN (
        'aarau',
        'olten',
        'online'
      )

      ORDER BY product_id, store_id

    `,[ids]);

  return result.rows;

}
