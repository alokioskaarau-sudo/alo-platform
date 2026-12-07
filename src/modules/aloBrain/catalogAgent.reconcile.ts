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

import {
  readCatalogMemory
} from "./catalogAgent.memory.js";

import {
  analyzeCatalogMemory
} from "./catalogAgent.memoryAnalysis.js";

import {
  buildAssignmentPlan
} from "./catalogAgent.assignment.js";

import {
  maintainCatalogQueue
} from "./catalogAgent.queue.js";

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

  // ALO_V4733D_MEMORY_INTEGRATION

  const memory = await readCatalogMemory();

  // ALO_V4734B_ASSIGNMENT_SHADOW

  const assignments = buildAssignmentPlan(
    shopify,
    core,
    memory
  );

  console.log(JSON.stringify({

    component: "ALO_BRAIN_CATALOG",

    event: "ASSIGNMENT_PLAN_ANALYZED",

    version: "V4734B",

    mode,

    scanned: assignments.scanned,

    counts: assignments.counts,

    candidates: assignments.candidates,

    planned: assignments.operations.length,

    deferred: assignments.deferred,

    automaticWritesAllowed: 0

  }));

  for (const operation of assignments.operations) {

    console.log(JSON.stringify({

      component: "ALO_BRAIN_CATALOG",

      event: "ASSIGNMENT_CANDIDATE",

      version: "V4734B",

      ...operation,

      automaticWriteAllowed: false

    }));

  }



  // ALO_V4734E_QUEUE_MAINTENANCE
  // Optional database-only queue persistence.
  // No Shopify mutation capability.

  const queue = await maintainCatalogQueue(
    assignments.operations
  );

  console.log(JSON.stringify({

    component: "ALO_BRAIN_CATALOG",

    event: "QUEUE_MAINTENANCE_COMPLETED",

    version: "V4734E",

    mode,

    ...queue

  }));

  const memoryReport = analyzeCatalogMemory(
    shopify,
    core,
    memory
  );

  console.log(JSON.stringify({

    component: "ALO_BRAIN_CATALOG",

    event: "MEMORY_ANALYZED",

    version: "V4733D",

    mode,

    memoryRows: memoryReport.memoryRows,

    counts: memoryReport.counts,

    correctionProposals:
      memoryReport.corrections.length,

    mysteryProducts:
      memoryReport.mystery.length,

    automaticWritesAllowed: 0

  }));

  for (const correction of memoryReport.corrections) {

    console.log(JSON.stringify({

      component: "ALO_BRAIN_CATALOG",

      event: "CORRECTION_PROPOSAL",

      version: "V4733D",

      ...correction

    }));

  }

  for (const box of memoryReport.mystery) {

    console.log(JSON.stringify({

      component: "ALO_BRAIN_CATALOG",

      event: "MYSTERY_PRODUCT_ANALYZED",

      version: "V4733D",

      ...box

    }));

  }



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
