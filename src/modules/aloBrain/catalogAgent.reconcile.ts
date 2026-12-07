import {
  buildCategoryPlan
} from "./catalogAgent.manager.js";

import {
  analyzeLiveCatalog
} from "./catalogAgent.adapter.js";

import {
  readShopifyCatalog
} from "./catalogAgent.shopify.js";

import {
  readCatalogCore
} from "./catalogAgent.core.js";

import type {
  AgentMode,
  AgentResult
} from "./catalogAgent.runtime.js";

export async function reconcileLiveCatalog(
  mode: AgentMode
): Promise<AgentResult> {

  // No mutations are implemented in this release.

  if (mode !== "SHADOW") {

    throw Error("CATALOG_APPLY_NOT_ENABLED");

  }

  if (
    process.env.ALO_BRAIN_CATALOG_ENABLED !== "1"
  ) {

    throw Error("CATALOG_AGENT_DISABLED");

  }

  const shopify = await readShopifyCatalog();

  const core = await readCatalogCore();

  const report = analyzeLiveCatalog(
    shopify,
    core
  );

  const plan = buildCategoryPlan(
    shopify,
    core
  );

  console.log(JSON.stringify({

    component: "ALO_BRAIN_CATALOG",

    event: "LIVE_CATALOG_ANALYZED",

    version: "V4732B",

    mode,

    scanned: shopify.length,

    coreRows: core.length,

    counts: report.counts,

    categories: report.categories,

    issues: report.issues,

    proposedOperations: plan.operations.length,

    stockPriority: plan.stockPriority.length,

    timestamp: new Date().toISOString()

  }));

  for (const operation of plan.operations) {

    console.log(JSON.stringify({

      component: "ALO_BRAIN_CATALOG",

      event: "SHADOW_PROPOSAL",

      productId: operation.id,

      title: operation.title,

      collection: operation.collection,

      subcategory: operation.subcategory,

      actions: operation.actions

    }));

  }

  return {

    scanned: shopify.length,

    planned: plan.operations.length,

    verified: 0,

    errors: 0

  };

}
