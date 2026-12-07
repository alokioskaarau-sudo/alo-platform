import {
  buildProductIntelligence
} from "./catalogAgent.productIntelligenceCore.js";

import {
  summarizeCatalogQualityV4753
} from "./catalogAgent.qualitySummary.v4753.js";

import {
  buildCollectionIntelligencePlan
} from "./catalogAgent.collectionPlan.js";

import {
  analyzeCatalogCoverage
} from "./catalogAgent.coverage.js";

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

import {
  executorEnabled
} from "./catalogAgent.executor.js";

import {
  runCatalogQueueOnce
} from "./catalogAgent.queueRunner.js";

export async function reconcileLiveCatalog(
  mode: AgentMode,
  assertHeld?: () => Promise<void>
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

  // ALO_V4737C_COVERAGE
  const coverage = analyzeCatalogCoverage(
    shopify,
    core
  );

  console.log(JSON.stringify({
    component: "ALO_BRAIN_CATALOG",
    event: "CATALOG_COVERAGE_ANALYZED",
    version: coverage.version,
    total: coverage.total,
    accounted: coverage.accounted,
    counts: coverage.counts,
    issueCounts: coverage.issueCounts,
    missingAssignments: coverage.missing.length,
    shopifyWrites: 0
  }));

  for (const item of coverage.missing) {
    console.log(JSON.stringify({
      component: "ALO_BRAIN_CATALOG",
      event: "COVERAGE_ASSIGNMENT_REQUIRED",
      version: coverage.version,
      ...item
    }));
  }



  // ALO_V4733D_MEMORY_INTEGRATION

  const memory = await readCatalogMemory();

  // ALO_V4738A_COLLECTION_PLAN
  const collectionPlan =
    buildCollectionIntelligencePlan(
      shopify,
      core,
      memory
    );

  console.log(JSON.stringify({
    component: "ALO_BRAIN_CATALOG",
    event: "COLLECTION_INTELLIGENCE_ANALYZED",
    version: collectionPlan.version,
    total: collectionPlan.total,
    counts: collectionPlan.counts,
    proposals: collectionPlan.proposals.length,
    automaticWritesAllowed: 0
  }));

  for (const proposal of collectionPlan.proposals) {
    console.log(JSON.stringify({
      component: "ALO_BRAIN_CATALOG",
      event: "COLLECTION_ASSIGNMENT_PROPOSED",
      version: collectionPlan.version,
      ...proposal
    }));
  }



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

  if (
    process.env.ALO_BRAIN_QUEUE_ENABLED === "1"
  ) {
    if (!assertHeld) {
      throw Error("QUEUE_REQUIRES_RUNTIME_LOCK");
    }
    await assertHeld();
  }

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


  // ALO_V4753_QUALITY_SUMMARY
  const qualitySnapshotV4753=
    buildProductIntelligence(shopify,core);

  const qualitySummaryV4753=
    summarizeCatalogQualityV4753(
      qualitySnapshotV4753.rows
    );

  console.log(JSON.stringify({
    component:"ALO_BRAIN_CATALOG",
    event:"CATALOG_QUALITY_SUMMARY",
    ...qualitySummaryV4753
  }));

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

  let execution = {
    enabled:false,
    processed:0,
    verified:0,
    errors:0
  };

  if (executorEnabled()) {

    if (!assertHeld) {
      throw Error("EXECUTOR_REQUIRES_RUNTIME_LOCK");
    }

    await assertHeld();

    execution=await runCatalogQueueOnce(
      assertHeld
    );

  }

  console.log(JSON.stringify({

    component:"ALO_BRAIN_CATALOG",

    event:"QUEUE_RUNNER_COMPLETED",

    version:"V4734I",

    ...execution

  }));

  return {

    scanned:shopify.length,

    planned:assignments.operations.length,

    verified:execution.verified,

    errors:execution.errors

  };

}
