import {
  analyzeLiveCatalog,
  type ShopifyRow,
  type CoreRow
} from "./catalogAgent.adapter.js";

import {
  MANAGED_COLLECTIONS
} from "./catalogAgent.manager.js";

import {
  isAloMysteryBox
} from "./catalogAgent.correction.js";

export const COVERAGE_VERSION = "V4737C";

const key = (id: unknown) =>
  String(id ?? "").split("/").pop() ?? "";

export function analyzeCatalogCoverage(
  shopify: ShopifyRow[],
  core: CoreRow[]
) {

  const report = analyzeLiveCatalog(shopify, core);

  const decisions = new Map(
    report.decisions.map(d => [key(d.id), d])
  );

  const coreIndex = new Map<string, CoreRow[]>();

  for (const row of core) {
    const id = key(row.shopify_product_id);
    const linked = coreIndex.get(id) ?? [];
    linked.push(row);
    coreIndex.set(id, linked);
  }

  const seen = new Set<string>();

  const counts: Record<string, number> = {};

  const issueCounts: Record<string, number> = {};

  const rows = shopify.map(p => {

    const id = key(p.id);

    if (!id || seen.has(id)) {
      throw Error("COVERAGE_DUPLICATE_IDENTITY");
    }

    seen.add(id);

    const d = decisions.get(id);

    if (!d) {
      throw Error("COVERAGE_DECISION_MISSING");
    }

    const linked = coreIndex.get(id) ?? [];

    const age = p.age?.value ?? null;

    const issues = new Set<string>();

    const collections =
      p.collections.nodes.map(c => c.handle);

    const target =
      d.classification?.collection ?? null;

    const subcategory =
      p.subcategory?.value ?? null;

    const text = [
      p.title,
      p.handle,
      p.productType,
      p.description ?? "",
      ...(p.tags ?? [])
    ].join(" ");

    if (age !== "NONE") {
      issues.add("AGE_NOT_CLEARED");
    }

    if (linked.length !== 1) {
      issues.add("CORE_LINK_NOT_UNIQUE");
    } else {

      if (linked[0].age_requirement !== age) {
        issues.add("AGE_CONFLICT");
      }

      const reviewedAt = Date.parse(
        linked[0].age_requirement_reviewed_at ?? ""
      );

      if (
        !Number.isFinite(reviewedAt) ||
        reviewedAt > Date.now()
      ) {
        issues.add("CORE_REVIEW_REQUIRED");
      }

    }

    if (!p.featuredImage?.url) {
      issues.add("IMAGE_MISSING");
    }

    if (
      p.collections.pageInfo.hasNextPage !== false
    ) {
      issues.add("COLLECTIONS_INCOMPLETE");
    }

    for (const issue of d.issues) {
      issues.add(
        typeof issue === "string"
          ? issue
          : "AGENT_REVIEW_REQUIRED"
      );
    }

    const special =
      isAloMysteryBox(p.title) ||
      /\b(?:nikotin|nicotine|tabak|tobacco|cbd|thc|cannabis|alkohol|alcohol|alcoholic|vodka|whisky|whiskey|vapes?|snus|terea|energy|mate|mystery|bundle)\b/i
        .test(text) ||
      collections.some(c => [
        "energy-drinks",
        "mystery-box",
        "mysterboxen",
        "bundles"
      ].includes(c));

    if (special) {
      issues.add("SPECIAL_PRODUCT_REVIEW");
    }

    if (
      /ohne[- ]landessprache|ohne[- ]etikett|ohne[- ]sticker|missing label|not for sale|nicht zum verkauf/i
        .test(text)
    ) {
      issues.add("LABEL_REVIEW_REQUIRED");
    }

    const managedMemberships =
      collections.filter(
        c => MANAGED_COLLECTIONS.has(c)
      );

    if (managedMemberships.length > 1) {
      issues.add("MULTIPLE_PRIMARY_COLLECTIONS");
    }

    let state: string;

    if (age === "AGE_16" || age === "AGE_18") {
      state = "AGE_REVIEW_AREA";

    } else if (age !== "NONE") {
      state = "AGE_REVIEW_REQUIRED";

    } else if (p.status !== "ACTIVE") {
      state = "INACTIVE";

    } else if (p.publishedOnPublication !== true) {
      state = "NOT_PUBLIC";

    } else if (special) {
      state = "SPECIAL_PRODUCT_REVIEW";

    } else if (issues.size > 0) {
      state = "DATA_REVIEW_REQUIRED";

    } else if (
      !target || !MANAGED_COLLECTIONS.has(target)
    ) {
      state = "CATEGORY_REVIEW_REQUIRED";

    } else if (!collections.includes(target)) {
      state = "COLLECTION_MISSING";

    } else if (!subcategory?.trim()) {
      state = "SUBCATEGORY_MISSING";

    } else if (
      !Number.isFinite(p.totalInventory)
    ) {
      state = "INVENTORY_UNKNOWN";

    } else if (p.totalInventory <= 0) {
      state = "OUT_OF_STOCK";

    } else {
      state = "CATALOG_COVERED";
    }

    counts[state] = (counts[state] ?? 0) + 1;

    for (const issue of issues) {
      issueCounts[issue] =
        (issueCounts[issue] ?? 0) + 1;
    }

    return {
      id: p.id,
      title: p.title,
      state,
      inventory: p.totalInventory,
      target,
      subcategory,
      suggestedSubcategory:
        d.classification?.subcategory ?? null,
      issues: [...issues],
      automaticWriteAllowed: false
    };

  });

  const accounted = Object.values(counts)
    .reduce((a,b) => a+b, 0);

  if (accounted !== shopify.length) {
    throw Error("COVERAGE_ACCOUNTING_FAILED");
  }

  const missing = rows.filter(r => [
    "COLLECTION_MISSING",
    "SUBCATEGORY_MISSING",
    "CATEGORY_REVIEW_REQUIRED"
  ].includes(r.state));

  return {
    version: COVERAGE_VERSION,
    total: shopify.length,
    accounted,
    counts,
    issueCounts,
    missing,
    rows,
    shopifyWrites: 0
  };

}
