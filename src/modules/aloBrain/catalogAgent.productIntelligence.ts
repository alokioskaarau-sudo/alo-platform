import {
  readShopifyCatalog
} from "./catalogAgent.shopify.js";

import {
  readCatalogCore
} from "./catalogAgent.core.js";

import {
  analyzeCatalogCoverage
} from "./catalogAgent.coverage.js";

import {
  executorEnabled
} from "./catalogAgent.executor.js";

export const PRODUCT_INTELLIGENCE_VERSION =
  "V4740D";

const CACHE_TTL_MS = 120000;

type CatalogRows =
  Awaited<ReturnType<typeof readShopifyCatalog>>;

type CoreRows =
  Awaited<ReturnType<typeof readCatalogCore>>;

function normalizeId(value: unknown): string {
  const text = String(value ?? "").trim();

  const match = text.match(
    /^(?:gid:\/\/shopify\/Product\/)?(\d+)$/
  );

  return match?.[1] ?? "";
}

function ageValue(value: unknown) {
  return value === "NONE" ||
    value === "AGE_16" ||
    value === "AGE_18"
      ? value
      : null;
}

export function buildProductIntelligence(
  shopify: CatalogRows,
  core: CoreRows,
  now = Date.now()
) {
  const coverage =
    analyzeCatalogCoverage(shopify,core);

  const products = new Map(
    shopify.map(p => [
      normalizeId(p.id),
      p
    ])
  );

  const links = new Map<
    string,
    CoreRows
  >();

  for (const c of core) {
    const id = normalizeId(
      c.shopify_product_id
    );

    if (!id) continue;

    const rows = links.get(id) ?? [];

    rows.push(c);

    links.set(id,rows);
  }

  const ageCounts = {
    NONE:0,
    AGE_16:0,
    AGE_18:0,
    UNKNOWN:0
  };

  const rows = coverage.rows.map(row => {
    const id = normalizeId(row.id);

    const product = products.get(id);

    const linked = links.get(id) ?? [];

    if (!product) {
      throw Error(
        "INTELLIGENCE_PRODUCT_MISSING"
      );
    }

    const unique =
      linked.length === 1
        ? linked[0]
        : null;

    const shopifyAge =
      ageValue(product.age?.value);

    const coreAge =
      ageValue(unique?.age_requirement);

    const reviewTime = Date.parse(
      unique?.age_requirement_reviewed_at
        ?? ""
    );

    const reviewed =
      unique !== null &&
      coreAge !== null &&
      Number.isFinite(reviewTime) &&
      reviewTime <= now;

    const agreement =
      shopifyAge !== null &&
      shopifyAge === coreAge;

    const ageVerified =
      reviewed && agreement;

    const internalAgeGroup =
      ageVerified
        ? shopifyAge ?? "UNKNOWN"
        : "UNKNOWN";

    ageCounts[internalAgeGroup]++;

    const totalInventory =
      Number.isFinite(product.totalInventory)
        ? product.totalInventory
        : null;

    return {
      id: row.id,

      coreId:unique?.id ?? null,

      title:row.title,

      state:row.state,

      shopifyStatus:product.status,

      published:
        product.publishedOnPublication
          === true,

      category:row.target,

      subcategory:row.subcategory,

      suggestedSubcategory:
        internalAgeGroup === "NONE"
          ? row.suggestedSubcategory
          : null,

      age:{
        shopify:shopifyAge,

        core:coreAge,

        reviewed,

        agreement,

        verified:ageVerified,

        internalGroup:internalAgeGroup,

        reviewedAt:
          reviewed
            ? new Date(
                reviewTime
              ).toISOString()
            : null
      },

      inventory:{
        shopifyTotal:totalInventory,

        locationVerified:false
      },

      issues:row.issues,

      automaticWriteAllowed:false
    };
  });

  return {
    version:PRODUCT_INTELLIGENCE_VERSION,

    generatedAt:new Date(now).toISOString(),

    source:"LIVE_CATALOG_READ",

    readOnly:true,

    total:coverage.total,

    accounted:coverage.accounted,

    coreRows:core.length,

    counts:coverage.counts,

    issueCounts:coverage.issueCounts,

    ageCounts,

    rows
  };
}

type Snapshot =
  ReturnType<typeof buildProductIntelligence>;

export function createIntelligenceReader(
  deps:{
    readShopify:()=>Promise<CatalogRows>;
    readCore:()=>Promise<CoreRows>;
    now:()=>number;
  }
) {
  let cache:Snapshot|null = null;

  let expiresAt = 0;

  let inFlight:Promise<Snapshot>|null = null;

  return async function readSnapshot() {
    if (
      cache &&
      deps.now() < expiresAt
    ) {
      return cache;
    }

    if (inFlight) {
      return inFlight;
    }

    inFlight = (async()=>{
      try {
        const shopify =
          await deps.readShopify();

        const core =
          await deps.readCore();

        const snapshot =
          buildProductIntelligence(
            shopify,
            core,
            deps.now()
          );

        cache = snapshot;

        expiresAt =
          deps.now() + CACHE_TTL_MS;

        return snapshot;
      } finally {
        inFlight = null;
      }
    })();

    return inFlight;
  };
}

export const readProductIntelligence =
  createIntelligenceReader({
    readShopify:readShopifyCatalog,
    readCore:readCatalogCore,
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

    executorEnabled:executorEnabled(),

    restrictedCheckoutEnabled:false
  };
}
