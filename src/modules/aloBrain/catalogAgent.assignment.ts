import type {
  ShopifyRow,
  CoreRow
} from "./catalogAgent.adapter.js";

import type {
  CatalogMemory
} from "./catalogAgent.correction.js";

import {
  reclassifyCatalogProduct,
  isAloMysteryBox
} from "./catalogAgent.correction.js";

import {
  MANAGED_COLLECTIONS
} from "./catalogAgent.manager.js";

export const ASSIGNMENT_VERSION = "V4734B";

export const MAX_ASSIGNMENTS_PER_RUN = 5;

const key = (id: string) =>
  String(id ?? "").split("/").pop() ?? "";

const allowedSubcategories = new Set([

  "Softdrinks",
  "Limonaden",
  "Eistee",
  "Säfte",
  "Milchgetränke",

  "Chips",
  "Cookies",
  "Gebäck",
  "Ramen",
  "Popcorn",
  "Nüsse",
  "Pickles",
  "Mochi",
  "Trockenfrüchte",
  "Cerealien",

  "Candy",
  "Fruchtgummi",
  "Freeze Dried",
  "Kaugummi",

  "Schokolade",
  "Riegel"

]);

export type AssignmentOperation = {

  id: string;

  title: string;

  coreId: string;

  expectedUpdatedAt: string;

  expectedSubcategory: null;

  collection: string;

  subcategory: string;

  inventory: number;

  reason: string;

  action: "CREATE_SUBCATEGORY";

  requiresFreshValidation: true;

  compareDigest: null;

};

export function evaluateAssignment(

  p: ShopifyRow,

  core: CoreRow[],

  memory: CatalogMemory[]

): {

  id: string;

  title: string;

  state: string;

  operation: AssignmentOperation | null;

} {

  const block = (state: string) => ({

    id: p.id,

    title: p.title,

    state,

    operation: null

  });

  if (
    !/^gid:\/\/shopify\/Product\/\d+$/.test(p.id)
    || !p.title?.trim()
    || !p.updatedAt
  ) {

    return block("INVALID_PRODUCT_IDENTITY");

  }

  // Never overwrite an existing metafield.
  // Empty values are also protected.

  if (p.subcategory != null) {

    return block("EXISTING_METAFIELD_PROTECTED");

  }

  // Historical decisions require separate review,
  // even when the metafield has been deleted.

  if (memory.some(
    m => key(m.shopifyProductId) === key(p.id)
  )) {

    return block("HISTORICAL_MEMORY_PROTECTED");

  }

  if (p.status !== "ACTIVE") {

    return block("INACTIVE");

  }

  if (p.publishedOnPublication !== true) {

    return block("NOT_PUBLIC");

  }

  if (!p.featuredImage?.url) {

    return block("IMAGE_MISSING");

  }

  if (p.collections.pageInfo.hasNextPage !== false) {

    return block("COLLECTION_DATA_INCOMPLETE");

  }

  if (p.age?.value !== "NONE") {

    return block("SHOPIFY_AGE_NOT_CLEARED");

  }

  const links = core.filter(
    c => key(c.shopify_product_id) === key(p.id)
  );

  if (links.length !== 1) {

    return block("CORE_LINK_NOT_UNIQUE");

  }

  const linked = links[0];

  if (
    linked.age_requirement !== "NONE"
    || !linked.age_requirement_reviewed_at
  ) {

    return block("CORE_AGE_NOT_CLEARED");

  }

  const reviewedAt = Date.parse(
    linked.age_requirement_reviewed_at
  );

  if (
    !Number.isFinite(reviewedAt)
    || reviewedAt > Date.now()
  ) {

    return block("INVALID_REVIEW_TIMESTAMP");

  }

  const text = [

    p.title,

    p.handle,

    p.productType,

    p.description ?? "",

    ...(p.tags ?? [])

  ].join(" ");

  if (
    isAloMysteryBox(p.title)
    ||
    /\b(?:nikotin|nicotine|tabak|tobacco|cbd|thc|cannabis|alkohol|alcohol|alcoholic|vodka|whisky|whiskey|vapes?|snus|terea|energy|mate|mystery|bundle)\b/i
      .test(text)
  ) {

    return block("SPECIAL_PRODUCT_REVIEW");

  }

  if (
    /ohne[- ]landessprache|ohne[- ]etikett|ohne[- ]sticker|missing label|not for sale|nicht zum verkauf/i
      .test(text)
  ) {

    return block("LABEL_REVIEW_REQUIRED");

  }

  const collections =
    p.collections.nodes.map(c => c.handle);

  if (
    collections.some(c =>

      [

        "energy-drinks",
        "mystery-box",
        "mysterboxen",
        "bundles"

      ].includes(c)

    )
  ) {

    return block("SPECIAL_COLLECTION_REVIEW");

  }

  const classification = reclassifyCatalogProduct({

    id: p.id,

    title: p.title,

    productType: p.productType,

    vendor: p.vendor,

    ageRequirement: "NONE",

    ageReviewed: true,

    active: true,

    published: true,

    inventory: p.totalInventory,

    collections,

    distributionBlocked: false

  });

  if (!classification) {

    return block("CLASSIFICATION_UNKNOWN");

  }

  if (
    !MANAGED_COLLECTIONS.has(
      classification.collection
    )
    ||
    !allowedSubcategories.has(
      classification.subcategory
    )
  ) {

    return block("CLASSIFICATION_OUTSIDE_SCOPE");

  }

  // Require specific product-form evidence.
  // Generic fallback rules are not sufficient.

  const strongReasons = new Set([

    "CEREAL_BAR_PRODUCT_FORM",
    "CEREAL_FORM_OVER_FLAVOUR",
    "JUICE_DRINK_CONTEXT",
    "BEVERAGE_IDENTITY_PRIORITY",
    "FREEZE_DRIED_FORM",
    "POPCORN_FORM",
    "BAKERY_STICK_FORM",
    "COOKIE_FORM_PRIORITY",
    "BAKERY_FORM_PRIORITY",
    "NUT_FORM_PRIORITY",
    "MOCHI_FORM_PRIORITY",
    "CHOCOLATE_CUP_FORM",
    "CRISPY_SNACK_FORM",
    "CHOCOLATE_CONFECTIONERY",
    "BAR_PRODUCT_FORM",
    "BAKERY_PRODUCT_FORM",
    "CEREAL_PRODUCT_FORM",
    "LOZENGE_PRODUCT_FORM",
    "FRUIT_DRINK_CONTEXT",
    "CARBONATED_DRINK_CONTEXT",
    "DRINK_TEA_CONTEXT",
    "DRINK_LEMONADE_CONTEXT",
    "DRINK_JUICE_CONTEXT",
    "DRINK_MILK_CONTEXT"

  ]);

  if (!strongReasons.has(
    classification.reason
  )) {

    return block("CLASSIFICATION_REVIEW_REQUIRED");

  }

  const primaryCollections = collections.filter(
    c => MANAGED_COLLECTIONS.has(c)
  );

  if (
    primaryCollections.length > 1 ||
    (
      primaryCollections.length === 1 &&
      primaryCollections[0] !== classification.collection
    )
  ) {
    return block("PRIMARY_COLLECTION_CONFLICT");
  }

  // Initial release must not add or remove
  // collection memberships.

  if (!collections.includes(
    classification.collection
  )) {

    return block("TARGET_COLLECTION_MISSING");

  }

  return {

    id: p.id,

    title: p.title,

    state: "ASSIGNMENT_CANDIDATE",

    operation: {

      id: p.id,

      title: p.title,

      coreId: linked.id,

      expectedUpdatedAt: new Date(p.updatedAt).toISOString(),

      expectedSubcategory: null,

      collection: classification.collection,

      subcategory: classification.subcategory,

      inventory: p.totalInventory,

      reason: classification.reason,

      action: "CREATE_SUBCATEGORY",

      requiresFreshValidation: true,

      compareDigest: null

    }

  };

}

export function buildAssignmentPlan(

  shopify: ShopifyRow[],

  core: CoreRow[],

  memory: CatalogMemory[]

) {

  const ids = shopify.map(p => p.id);

  if (new Set(ids).size !== ids.length) {

    throw Error("DUPLICATE_SHOPIFY_PRODUCT");

  }

  const decisions = shopify.map(
    p => evaluateAssignment(p,core,memory)
  );

  const counts: Record<string,number> = {};

  for (const d of decisions) {

    counts[d.state] = (counts[d.state] ?? 0)+1;

  }

  const candidates = decisions

    .flatMap(d =>
      d.operation ? [d.operation] : []
    )

    .sort((a,b) =>

      Number(b.inventory > 0)
      - Number(a.inventory > 0)

      || a.title.localeCompare(b.title)

      || a.id.localeCompare(b.id)

    );

  return {

    version: ASSIGNMENT_VERSION,

    mode: "PLAN_ONLY" as const,

    scanned: shopify.length,

    counts,

    candidates: candidates.length,

    operations: candidates.slice(
      0,MAX_ASSIGNMENTS_PER_RUN
    ),

    deferred: Math.max(
      0,candidates.length-MAX_ASSIGNMENTS_PER_RUN
    ),

    automaticWritesAllowed: 0,

    decisions

  };

}
