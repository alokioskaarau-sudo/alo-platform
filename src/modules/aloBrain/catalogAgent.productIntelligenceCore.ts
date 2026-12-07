import {
  analyzeCategoryQuality
} from "./catalogAgent.categoryQuality.js";

import {
  analyzeProductInventory,
  type InventorySourceRow
} from "./catalogAgent.inventory.js";

import type {
  readShopifyCatalog
} from "./catalogAgent.shopify.js";

import type {
  readCatalogCore
} from "./catalogAgent.core.js";

import {
  analyzeCatalogCoverage
} from "./catalogAgent.coverage.js";



export const PRODUCT_INTELLIGENCE_VERSION =
  "V4741B";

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
  now = Date.now(),
  inventoryRows: InventorySourceRow[] = []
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

  const inventoryIndex = new Map<
    string,
    InventorySourceRow[]
  >();

  for (const stock of inventoryRows) {

    const id = String(stock.product_id).trim();

    const entries =
      inventoryIndex.get(id) ?? [];

    entries.push(stock);

    inventoryIndex.set(id,entries);

  }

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

    const coreId =
      unique?.id ?? null;

    const recordedStock =
      analyzeProductInventory(
        coreId,
        coreId === null
          ? []
          : inventoryIndex.get(
              String(coreId).trim()
            ) ?? [],
        now
      );

    // Recorded stock is not live Shopify stock.
    // Online snapshots may overlap physical stock.
    // Therefore do not advertise a combined total.

    const locationEvidence = {

      ...recordedStock,

      totalQuantity:null,

      locationVerified:false,

      availableAtAnyLocation:null,

      snapshotOnly:true,

      onlineLiveVerified:false,

      physicalStockVerified:false,

      locations:
        recordedStock.locations.map(location=>({

          ...location,

          source:
            "ALO_CORE_STOCK_SNAPSHOT" as const,

          liveVerified:false,

          deliveryAvailabilityVerified:false

        }))

    };

    const categoryQuality =
      analyzeCategoryQuality({

        target:row.target,

        subcategory:row.subcategory,

        collections:
          product.collections.nodes.map(
            c=>c.handle
          ),

        collectionsComplete:
          product.collections.pageInfo
            .hasNextPage===false

      });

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

        locationVerified:false,

        recordedStock:locationEvidence
      },

      categoryQuality,

      issues:Array.from(new Set([
        ...row.issues,
        ...categoryQuality.issues
      ])),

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

    issueCounts:rows.reduce(
      (counts,row)=>{

        for(const issue of row.issues){

          counts[issue]=
            (counts[issue]??0)+1;

        }

        return counts;

      },
      {} as Record<string,number>
    ),

    categoryQualitySummary:{

      productsWithStructuralReview:
        rows.filter(
          r=>r.categoryQuality
            .structuralReviewRequired
        ).length,

      productsWithoutSubcategory:
        rows.filter(
          r=>!r.subcategory?.trim()
        ).length,

      multiplePrimaryCollections:
        rows.filter(
          r=>r.categoryQuality
            .primaryMemberships.length>1
        ).length,

      automaticWritesAllowed:0

    },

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

    readInventory?:(
      coreIds:Array<string | number>
    )=>Promise<InventorySourceRow[]>;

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

    inFlight = Promise.resolve().then(async()=>{
      try {
        const shopify =
          await deps.readShopify();

        const core =
          await deps.readCore();

        const inventoryRows =
          deps.readInventory
            ? await deps.readInventory(
                core.map(row=>row.id)
              )
            : [];

        const snapshot =
          buildProductIntelligence(
            shopify,
            core,
            deps.now(),
            inventoryRows
          );

        cache = snapshot;

        expiresAt =
          deps.now() + CACHE_TTL_MS;

        return snapshot;
      } finally {
        inFlight = null;
      }
    });

    return inFlight;
  };
}



export function canReadProductIntelligence(
  actor: {
    active?: boolean;
    role?: unknown;
  } | null | undefined
): boolean {
  return (
    actor?.active === true &&
    actor.role === "ADMIN"
  );
}
