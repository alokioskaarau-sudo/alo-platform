export const CATALOG_AGENT_VERSION = "V4726";

export type CatalogProduct = {
  id: string;
  title: string;
  productType?: string;
  vendor?: string;
  subcategory?: string;
  ageRequirement?: string | null;
  ageReviewed?: boolean;
  active: boolean;
  published: boolean;
  inventory: number;
  collections: string[];
  distributionBlocked?: boolean;
};

export type CatalogClassification = {
  category: string;
  collection: string;
  subcategory: string;
  reason: string;
};

export function normalizeCatalogText(
  value: unknown
): string {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const routes: Record<string, [string, string]> = {
  "Fruchtgummi": ["Sweets", "sweets-candys"],
  "Candy": ["Sweets", "sweets-candys"],
  "Freeze Dried": ["Sweets", "sweets-candys"],
  "Kaugummi": ["Sweets", "sweets-candys"],
  "Wassereis": ["Sweets", "sweets-candys"],
  "Chips": ["Snacks", "snacks-1"],
  "Cookies": ["Snacks", "snacks-1"],
  "Gebäck": ["Snacks", "snacks-1"],
  "Ramen": ["Snacks", "snacks-1"],
  "Mochi": ["Snacks", "snacks-1"],
  "Popcorn": ["Snacks", "snacks-1"],
  "Nüsse": ["Snacks", "snacks-1"],
  "Pickles": ["Snacks", "snacks-1"],
  "Trockenfrüchte": ["Snacks", "snacks-1"],
  "Cerealien": ["Snacks", "snacks-1"],
  "Softdrinks": ["Drinks", "drinks"],
  "Limonaden": ["Drinks", "drinks"],
  "Energy": ["Drinks", "drinks"],
  "Eistee": ["Drinks", "drinks"],
  "Mate": ["Drinks", "drinks"],
  "Säfte": ["Drinks", "drinks"],
  "Milchgetränke": ["Drinks", "drinks"],
  "Schokolade": [
    "Schokolade",
    "alo-builder-schokolade"
  ],
  "Riegel": [
    "Riegel",
    "alo-builder-riegel"
  ],
  "Mystery": ["Mystery", "mystery-box"],
  "Bundles": ["Bundles", "bundles"]
};

function result(
  subcategory: string,
  reason: string
): CatalogClassification | null {

  const route = routes[subcategory];

  if (!route) return null;

  return {
    category: route[0],
    collection: route[1],
    subcategory,
    reason
  };
}

export function classifyCatalogProduct(
  product: CatalogProduct
): CatalogClassification | null {

  const title = normalizeCatalogText(
    product.title
  );

  const type = normalizeCatalogText(
    product.productType
  );

  const text = `${title} ${type}`;

  const manual = Object.keys(routes).find(
    key =>
      normalizeCatalogText(key) ===
      normalizeCatalogText(product.subcategory)
  );

  if (product.subcategory?.trim()) {
    return manual
      ? result(manual, "MANUAL_OVERRIDE")
      : null;
  }

  // Specific product forms take precedence
  // over ambiguous supplier product types.

  const rules: [RegExp, string][] = [

    [/\bmystery box\b/, "Mystery"],
    [/\balo bundle\b/, "Bundles"],

    [
      /\bfreeze dried\b|\bgefriergetrocknet|\bchaos candy freezes\b/,
      "Freeze Dried"
    ],

    [
      /\bkaugummi\b|\bchewing gum\b|\btubble gum\b|\bairheads gum\b|\bbubblicious\b/,
      "Kaugummi"
    ],

    [/\bice pops?\b|\bwassereis\b/, "Wassereis"],

    [/\bcookies?\b|\boreo\b/, "Cookies"],

    [
      /\bbiscuits?\b|\bgeb[aä]ck\b|\bpocky\b/,
      "Gebäck"
    ],

    [/\bmochi\b/, "Mochi"],

    [/\bpopcorn\b/, "Popcorn"],

    [
      /\bramen\b|\bbuldak\b|\binstant noodles\b/,
      "Ramen"
    ],

    [/\bpickles?\b|\bvan holten\b/, "Pickles"],

    [
      /\bchips\b|\btakis\b|\bpringles\b|\bdoritos\b/,
      "Chips"
    ],

    [
      /\bfruchtgummi\b|\bgumm(y|ies)\b|\bsour patch\b|\bharibo\b|\bhitschies\b/,
      "Fruchtgummi"
    ],

    [
      /\btoxic waste\b|\bairheads\b|\bmike and ike\b|\bmike ike\b|\bcandy\b|\bkaubonbons?\b|\blollipops?\b|\bmarshmallows?\b/,
      "Candy"
    ],

    [
      /\benergy drink\b|\bred bull\b|\bmonster energy\b/,
      "Energy"
    ],

    [/\beistee\b|\biced tea\b|\bice tea\b/, "Eistee"],

    [/\bmate\b/, "Mate"],

    [
      /\bjarritos\b|\blimonade\b|\blemonade\b/,
      "Limonaden"
    ],

    [
      /\bsoftdrink\b|\bsoftdrinks\b|\bfanta\b|\bsprite\b|\bcoca cola\b|\bpepsi\b/,
      "Softdrinks"
    ],

    [
      /\bschokoriegel\b|\bchocolate bar\b|\bkitkat\b/,
      "Riegel"
    ],

    [/\bschokolade\b|\bchocolate\b/, "Schokolade"]

  ];

  for (const [pattern, subcategory] of rules) {

    if (pattern.test(title)) {
      return result(
        subcategory,
        "TITLE_CLASSIFICATION"
      );
    }

  }

  for (const [pattern, subcategory] of rules) {

    if (pattern.test(type)) {
      return result(
        subcategory,
        "TYPE_CLASSIFICATION"
      );
    }

  }

  const exactType = Object.keys(routes).find(
    key => normalizeCatalogText(key) === type
  );

  if (exactType) {
    return result(exactType, "EXACT_TYPE");
  }

  return null;

}

export function canonicalCatalogBrand(
  vendor: string
): string {

  const key = normalizeCatalogText(vendor)
    .replace(/\s/g, "");

  const aliases: Record<string, string> = {
    arizona: "AriZona",
    arizonaicedtea: "AriZona",
    arizonatea: "AriZona",
    cocacola: "Coca-Cola",
    cocacolacompany: "Coca-Cola",
    mikeike: "Mike & Ike",
    mikeandike: "Mike & Ike",
    amospeelerz: "Amos",
    amos: "Amos",
    heyyygums: "Heyyy",
    heyyy: "Heyyy"
  };

  return aliases[key] ?? vendor.trim();

}

export function analyzeCatalogProduct(
  product: CatalogProduct
) {

  const classification =
    classifyCatalogProduct(product);

  const base = {
    id: product.id,
    title: product.title,
    classification,
    brand: canonicalCatalogBrand(
      product.vendor ?? ""
    ),
    inventory: product.inventory
  };

  if (
    product.ageRequirement !== "NONE" ||
    !product.ageReviewed ||
    product.distributionBlocked
  ) {

    return {
      ...base,
      state: "RESTRICTED",
      actions: [] as string[]
    };

  }

  if (!product.active) {
    return {
      ...base,
      state: "INACTIVE",
      actions: [] as string[]
    };
  }

  if (!product.published) {
    return {
      ...base,
      state: "NOT_PUBLIC",
      actions: [] as string[]
    };
  }

  if (!classification) {
    return {
      ...base,
      state: "REVIEW_REQUIRED",
      actions: [] as string[]
    };
  }

  const actions: string[] = [];

  if (
    !product.collections.includes(
      classification.collection
    )
  ) {

    actions.push("ADD_COLLECTION");

  }

  if (!product.subcategory?.trim()) {
    actions.push("SET_SUBCATEGORY");
  }

  const state =
    actions.includes("ADD_COLLECTION")
      ? "MISSING_COLLECTION"
      : actions.includes("SET_SUBCATEGORY")
        ? "MISSING_SUBCATEGORY"
        : product.inventory <= 0
          ? "OUT_OF_STOCK"
          : "READY";

  return {
    ...base,
    state,
    actions
  };

}

export function analyzeCatalog(
  products: CatalogProduct[]
) {

  const decisions = products.map(
    analyzeCatalogProduct
  );

  const counts: Record<string, number> = {};

  for (const decision of decisions) {

    counts[decision.state] =
      (counts[decision.state] ?? 0) + 1;

  }

  return {
    version: CATALOG_AGENT_VERSION,
    total: products.length,
    counts,
    decisions
  };

}
