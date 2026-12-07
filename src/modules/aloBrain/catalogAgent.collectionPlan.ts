import type {
  ShopifyRow,
  CoreRow
} from "./catalogAgent.adapter.js";

import type {
  CatalogMemory
} from "./catalogAgent.correction.js";

import {
  evaluateAssignment
} from "./catalogAgent.assignment.js";

import {
  reclassifyCatalogProduct
} from "./catalogAgent.correction.js";

import {
  MANAGED_COLLECTIONS
} from "./catalogAgent.manager.js";

export const COLLECTION_PLAN_VERSION = "V4738A";

const key = (id: unknown) =>
  String(id ?? "").split("/").pop() ?? "";

export function evaluateCollectionPlan(
  p: ShopifyRow,
  core: CoreRow[],
  memory: CatalogMemory[]
) {

  const block = (state: string) => ({
    id: p.id,
    title: p.title,
    state,
    proposal: null
  });

  if (p.age?.value !== "NONE") {
    return block("AGE_REVIEW_REQUIRED");
  }

  if (
    !/^gid:\/\/shopify\/Product\/[1-9]\d*$/.test(p.id)
    || !p.title?.trim()
    || !Number.isFinite(Date.parse(p.updatedAt))
  ) {
    return block("INVALID_PRODUCT_IDENTITY");
  }

  if (
    p.status !== "ACTIVE" ||
    p.publishedOnPublication !== true
  ) {
    return block("NOT_PUBLIC");
  }

  if (
    !p.collections ||
    p.collections.pageInfo?.hasNextPage !== false
  ) {
    return block("COLLECTIONS_INCOMPLETE");
  }

  const collections =
    p.collections.nodes.map(c => c.handle);

  const primary = collections.filter(
    c => MANAGED_COLLECTIONS.has(c)
  );

  if (primary.length > 1) {
    return block("PRIMARY_COLLECTION_CONFLICT");
  }

  if (memory.some(
    m => key(m.shopifyProductId) === key(p.id)
  )) {
    return block("MEMORY_PROTECTED");
  }

  const classification = reclassifyCatalogProduct({
    id: p.id,
    title: p.title,
    productType: p.productType,
    vendor: p.vendor,
    ageRequirement: "NONE",
    active: p.status === "ACTIVE",
    published: p.publishedOnPublication,
    inventory: p.totalInventory,
    collections
  });

  if (
    !classification ||
    !MANAGED_COLLECTIONS.has(
      classification.collection
    )
  ) {
    return block("CLASSIFICATION_REVIEW");
  }

  if (
    primary.length === 1 &&
    primary[0] !== classification.collection
  ) {
    return block("PRIMARY_COLLECTION_CONFLICT");
  }

  const existing = p.subcategory?.value ?? null;

  if (
    p.subcategory != null &&
    existing !== classification.subcategory
  ) {
    return block("EXISTING_SUBCATEGORY_PROTECTED");
  }

  if (collections.includes(
    classification.collection
  )) {
    return block("COLLECTION_ALREADY_PRESENT");
  }

  // Synthetic planning input only.
  // Reuse all existing assignment safety checks.
  // This does not modify the real Shopify product.

  const simulated: ShopifyRow = {
    ...p,
    subcategory: null,
    collections: {
      nodes: [
        ...p.collections.nodes,
        {handle: classification.collection}
      ],
      pageInfo: {
        hasNextPage: false
      }
    }
  };

  const validation = evaluateAssignment(
    simulated,
    core,
    memory
  );

  if (!validation.operation) {
    return block(validation.state);
  }

  if (
    validation.operation.collection !==
      classification.collection ||
    validation.operation.subcategory !==
      classification.subcategory
  ) {
    return block("CLASSIFICATION_CONFLICT");
  }

  return {
    id: p.id,
    title: p.title,
    state: "COLLECTION_PROPOSAL",
    proposal: {
      productId: p.id,
      coreId: validation.operation.coreId,
      expectedUpdatedAt:
        validation.operation.expectedUpdatedAt,
      expectedSubcategory: existing,
      expectedCollections: [...collections].sort(),
      collection: classification.collection,
      subcategory: classification.subcategory,
      reason: classification.reason,
      inventory: p.totalInventory,
      actions: existing === null
        ? ["ADD_COLLECTION","CREATE_SUBCATEGORY"]
        : ["ADD_COLLECTION"],
      automaticWriteAllowed: false,
      requiresFreshValidation: true
    }
  };

}

export function buildCollectionIntelligencePlan(
  shopify: ShopifyRow[],
  core: CoreRow[],
  memory: CatalogMemory[]
) {

  if (
    new Set(shopify.map(p => key(p.id))).size
    !== shopify.length
  ) {
    throw Error("DUPLICATE_PRODUCT_IDENTITY");
  }

  const decisions = shopify.map(
    p => evaluateCollectionPlan(p,core,memory)
  );

  const counts: Record<string,number> = {};

  for (const d of decisions) {
    counts[d.state] = (counts[d.state] ?? 0)+1;
  }

  const proposals = decisions
    .flatMap(d => d.proposal ? [d.proposal] : [])
    .sort((a,b) =>
      Number(b.inventory > 0)
      - Number(a.inventory > 0)
      || a.productId.localeCompare(b.productId)
    );

  return {
    version: COLLECTION_PLAN_VERSION,
    total: shopify.length,
    counts,
    proposals,
    automaticWritesAllowed: 0,
    shopifyWrites: 0
  };

}
