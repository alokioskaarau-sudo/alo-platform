import {
  MANAGED_COLLECTIONS
} from "./catalogAgent.manager.js";

export type CategoryQualityInput = {
  target: string | null;
  subcategory: string | null;
  collections: string[];
  collectionsComplete: boolean;
};

export function analyzeCategoryQuality(
  input: CategoryQualityInput
) {

  const issues = new Set<string>();

  const memberships = Array.from(
    new Set(
      input.collections.filter(
        c => MANAGED_COLLECTIONS.has(c)
      )
    )
  ).sort();

  const targetKnown =
    input.target !== null &&
    MANAGED_COLLECTIONS.has(input.target);

  if (!input.collectionsComplete) {

    issues.add(
      "CATEGORY_EVIDENCE_INCOMPLETE"
    );

  }

  if (input.collectionsComplete) {

    if (memberships.length > 1) {

      issues.add(
        "MULTIPLE_PRIMARY_COLLECTIONS"
      );

    }

    if (targetKnown) {

      if (memberships.length === 0) {

        issues.add(
          "PRIMARY_COLLECTION_MISSING"
        );

      } else if (
        !memberships.includes(
          input.target!
        )
      ) {

        issues.add(
          "PRIMARY_COLLECTION_MISMATCH"
        );

      }

    }

  }

  if (!targetKnown) {

    issues.add(
      "PRIMARY_CATEGORY_REVIEW"
    );

  }

  if (!input.subcategory?.trim()) {

    issues.add(
      "SUBCATEGORY_MISSING"
    );

  }

  return {

    version:"V4743A",

    expectedPrimary:
      targetKnown
        ? input.target
        : null,

    primaryMemberships:memberships,

    collectionsComplete:
      input.collectionsComplete,

    existingSubcategory:
      input.subcategory,

    issues:[...issues],

    structuralReviewRequired:
      issues.size > 0,

    automaticWriteAllowed:false,

    publicationPermission:false

  };

}
