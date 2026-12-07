import type {
  CatalogProduct
} from "./catalogAgent.engine.js";

import {
  intelligentClassification
} from "./catalogAgent.intelligence.js";

export type MemoryOrigin =
  | "ALO_BRAIN"
  | "MANUAL"
  | "UNKNOWN";

export interface CatalogMemory {

  shopifyProductId: string;

  productTitle: string;

  assignedSubcategory: string;

  assignedCollection: string;

  origin: MemoryOrigin;

  verificationState: string;

  compareDigest?: string | null;

}

export interface LiveEvidence {

  compareDigest: string | null;

  metafieldUpdatedAt: string | null;

  collectionsComplete: boolean;

  ownershipProven: boolean;

  eligibilityVerified: boolean;

}

export function isAloMysteryBox(
  title: string
): boolean {

  const normalized = title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .trim();

  return /^ALO\s+(?:(?:SNACK|DRINK|MIX|SWEETS?)\s+BOX|MYSTERY\s*BOX)\b/i
    .test(normalized);

}

export function mysteryBoxSize(
  title: string
): string | null {

  if (!isAloMysteryBox(title)) {
    return null;
  }

  const match = title.match(
    /\bBOX\s+(XXL|XL|L|M|S)\b/i
  );

  return match?.[1]?.toUpperCase() ?? null;

}

export function mysteryBoxType(
  title: string
): string | null {

  if (!isAloMysteryBox(title)) {
    return null;
  }

  const match = title.match(
    /^ALO\s+(SNACK|DRINK|MIX|SWEETS?)\s+BOX\b/i
  );

  return match?.[1]?.toUpperCase() ?? null;

}

export function reclassifyCatalogProduct(
  product: CatalogProduct
) {

  const title = product.title;

  const type = product.productType ?? "";

  if (isAloMysteryBox(title)) {

    return {

      category: "Mystery",

      collection: "mystery-box",

      subcategory: "Mystery",

      reason: "ALO_BOX_IDENTITY"

    };

  }

  if (

    /^LUCKY CHARMS\b/i.test(title) &&

    /\bBAR\b/i.test(title)

  ) {

    return {

      category: "Riegel",

      collection: "alo-builder-riegel",

      subcategory: "Riegel",

      reason: "CEREAL_BAR_PRODUCT_FORM"

    };

  }

  if (

    /\bCEREAL(?:S|\s+SNACKS)?\b|CEREALIEN|FRÜHSTÜCK/i
      .test(type) &&

    !/\bBAR\b|\bRIEGEL\b/i.test(title)

  ) {

    return {

      category: "Snacks",

      collection: "snacks-1",

      subcategory: "Cerealien",

      reason: "CEREAL_FORM_OVER_FLAVOUR"

    };

  }

  if (

    /^ARIZONA\b/i.test(title) &&

    /JUICE COCKTAIL|FRUCHTSAFTCOCKTAIL/i
      .test(title)

  ) {

    return {

      category: "Drinks",

      collection: "drinks",

      subcategory: "Säfte",

      reason: "JUICE_DRINK_CONTEXT"

    };

  }

  return intelligentClassification({

    ...product,

    subcategory: undefined

  });

}

export function evaluateCorrection(

  product: CatalogProduct,

  memory: CatalogMemory | null,

  evidence: LiveEvidence

) {

  const protectedResult = (state: string) => ({

    id: product.id,

    title: product.title,

    state,

    proposed: null,

    automaticWriteAllowed: false

  });

  if (

    product.ageRequirement !== "NONE" ||

    !product.ageReviewed ||

    !product.active ||

    !product.published ||

    product.distributionBlocked ||

    !evidence.eligibilityVerified

  ) {

    return protectedResult(
      "ELIGIBILITY_PROTECTED"
    );

  }

  if (!evidence.collectionsComplete) {

    return protectedResult(
      "COLLECTION_DATA_INCOMPLETE"
    );

  }

  if (!memory) {

    return protectedResult(
      "OWNERSHIP_UNKNOWN"
    );

  }

  if (

    memory.origin !== "ALO_BRAIN" ||

    memory.shopifyProductId !== product.id ||

    memory.productTitle !== product.title

  ) {

    return protectedResult(
      "MANUAL_OR_IDENTITY_PROTECTED"
    );

  }

  if (

    product.subcategory !==
      memory.assignedSubcategory

  ) {

    return protectedResult(
      "EXTERNAL_CHANGE_PROTECTED"
    );

  }

  if (

    !product.collections.includes(
      memory.assignedCollection
    )

  ) {

    return protectedResult(
      "COLLECTION_DRIFT_PROTECTED"
    );

  }

  const proposed = reclassifyCatalogProduct(
    product
  );

  if (!proposed) {

    return protectedResult(
      "CLASSIFICATION_REVIEW_REQUIRED"
    );

  }

  const changed =

    proposed.subcategory !==
      memory.assignedSubcategory ||

    proposed.collection !==
      memory.assignedCollection;

  if (!changed) {

    return {

      id: product.id,

      title: product.title,

      state: "NO_CORRECTION_REQUIRED",

      proposed,

      automaticWriteAllowed: false

    };

  }

  // No automatic overwrite capability
  // in V4733C, even with matching digests.

  return {

    id: product.id,

    title: product.title,

    state: "CORRECTION_REVIEW_REQUIRED",

    proposed,

    historicalSubcategory:
      memory.assignedSubcategory,

    historicalCollection:
      memory.assignedCollection,

    expectedCompareDigest:
      evidence.compareDigest,

    expectedMetafieldUpdatedAt:
      evidence.metafieldUpdatedAt,

    targetCollectionPresent:
      product.collections.includes(
        proposed.collection
      ),

    ownershipProven: false,

    automaticWriteAllowed: false

  };

}
