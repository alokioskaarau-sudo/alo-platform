import {
  readCatalogInventory
} from "./catalogAgent.inventoryReader.js";

import {
  readShopifyCatalog
} from "./catalogAgent.shopify.js";

import {
  readCatalogCore
} from "./catalogAgent.core.js";

import {
  executorEnabled
} from "./catalogAgent.executor.js";

import {
  createIntelligenceReader
} from "./catalogAgent.productIntelligenceCore.js";

export * from "./catalogAgent.productIntelligenceCore.js";

export const readProductIntelligence =
  createIntelligenceReader({
    readShopify:readShopifyCatalog,
    readCore:readCatalogCore,
    readInventory:readCatalogInventory,
    now:Date.now
  });

export function intelligenceRuntimeFlags() {
  return {
    catalogEnabled:
      process.env
        .ALO_BRAIN_CATALOG_ENABLED === "1",

    queueEnabled:
      process.env
        .ALO_BRAIN_QUEUE_ENABLED === "1",

    executorEnabled:executorEnabled()
  };
}
