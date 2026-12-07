import {
  decideProductAgeUpdate
} from "../modules/productOps/productAgeAuthorization.v4745.js";

import {
  normalizeProfileCandidateV4479
} from "../services/productProfileScan.v4479.js";

// ALO_V4481_PROFILE_PERSISTENCE

import { db } from "./db.js";

export type ProductAgeRequirement =
  | "NONE"
  | "AGE_16"
  | "AGE_18";

export type ProductMasterInput = {

  profileCandidate?:unknown;

  barcode: string;
  title: string;
  ageRequirement?: ProductAgeRequirement;
  ageRequirementReviewed?: boolean;
  brand?: string | null;
  productName?: string | null;
  flavor?: string | null;
  unitSize?: string | null;
  netWeight?: string | null;
  manufacturer?: string | null;
  traces?: string[];
  servingSize?: string | null;
  servingRecommendation?: string | null;
  caffeine?: string | number | null;
  category?: string | null;
  subcategory?: string | null;
  country?: string | null;
  shortDescription?: string | null;
  descriptionHtml?: string | null;
  ingredients?: string | null;
  allergens?: string | string[] | null;
  nutrition?: string | null;
  nutritionPer100?: unknown;
  dietary?: unknown;
  tags?: string[];
  searchKeywords?: string[];
  seoTitle?: string | null;
  seoDescription?: string | null;
  vendor?: string | null;
  productType?: string | null;
  confidence?: number | null;
  fieldConfidence?: unknown;
  warnings?: string[];
  sourceType?: string | null;
  sourceData?: unknown;
  aiDraft?: unknown;
  commerce?: unknown;
  expectedRowVersion?: string | null;
  reviewedBy?: string | null;
};

export type ProductMasterRecord = {
  id: number;
  row_version?: string;
  barcode: string;
  title: string;
  age_requirement: ProductAgeRequirement;
  age_requirement_reviewed_at: string | null;
  brand: string | null;
  product_name: string | null;
  flavor: string | null;
  unit_size: string | null;
  net_weight: string | null;
  manufacturer: string | null;
  traces: string[];
  serving_size: string | null;
  serving_recommendation: string | null;
  caffeine: string | null;
  category: string | null;
  subcategory: string | null;
  country: string | null;
  short_description: string | null;
  description_html: string | null;
  ingredients: string | null;
  allergens: string | null;
  nutrition: string | null;
  nutrition_per_100: unknown;
  dietary: unknown;
  tags: string[];
  search_keywords: string[];
  seo_title: string | null;
  seo_description: string | null;
  vendor: string | null;
  product_type: string | null;
  confidence: number | null;
  field_confidence: unknown;
  warnings: string[];
  review_status: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  shopify_status: string;
  shopify_product_id: string | null;
  shopify_variant_id: string | null;
  shopify_inventory_item_id: string | null;
  source_type: string | null;
  source_data: unknown;
  ai_draft: unknown;
  created_at: string;
  updated_at: string;
};

function cleanBarcode(value: unknown): string {
  return String(value ?? "").trim().replace(/\s+/g, "");
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const valueClean = value.trim();
  return valueClean || null;
}

function cleanArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

export async function getProductByBarcode(
  barcodeInput: string
): Promise<ProductMasterRecord | null> {
  const barcode = cleanBarcode(barcodeInput);

  if (!barcode) {
    return null;
  }

  const result = await db.query<ProductMasterRecord>(
    `
      SELECT *
      FROM products
      WHERE barcode = $1
      LIMIT 1
    `,
    [barcode]
  );

  return result.rows[0] ?? null;
}

export async function getProductById(
  id: number
): Promise<ProductMasterRecord | null> {
  const result = await db.query<ProductMasterRecord>(
    `
      SELECT *, xmin::text AS row_version
      FROM products
      WHERE id = $1
      LIMIT 1
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function saveProduct(
  input: ProductMasterInput,
  actor?: unknown
): Promise<ProductMasterRecord> {
  if (
    input.ageRequirementReviewed === true &&
    input.ageRequirement !== "NONE" &&
    input.ageRequirement !== "AGE_16" &&
    input.ageRequirement !== "AGE_18"
  ) {
    throw new Error(
      "PRODUCT_AGE_REQUIREMENT_REQUIRED_FOR_REVIEW"
    );
  }
  const profileProvidedV4481=
    Object.prototype.hasOwnProperty.call(
      input,"profileCandidate"
    );

  const profileCandidateV4481=
    profileProvidedV4481
      ?normalizeProfileCandidateV4479(
          input.profileCandidate
        )
      :null;

  const barcode = cleanBarcode(input.barcode);
  const title = cleanText(input.title)?.toUpperCase();

  if (!barcode) {
    throw new Error("Barcode fehlt.");
  }

  if (!title) {
    throw new Error("Produkttitel fehlt.");
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const previousResult =
      await client.query<ProductMasterRecord>(
        `
          SELECT *, xmin::text AS row_version
          FROM products
          WHERE barcode = $1
          FOR UPDATE
        `,
        [barcode]
      );

    const previous = previousResult.rows[0] ?? null;

    // ALO_V4745G_AUTHORITATIVE_AGE_WRITE
    // Authorize against the locked database row,
    // never against client-provided review metadata.

    const ageDecisionV4745 =
      decideProductAgeUpdate({
        actor,
        requestedReview:
          input.ageRequirementReviewed,
        requestedAge:
          input.ageRequirement,
        existingAge:
          previous?.age_requirement,
        existingReviewedAt:
          previous?.age_requirement_reviewed_at
      });

    if (ageDecisionV4745 === "FORBIDDEN") {
      throw new Error("PRODUCT_AGE_REVIEW_FORBIDDEN");
    }

    if (ageDecisionV4745 === "INVALID") {
      throw new Error(
        "PRODUCT_AGE_REQUIREMENT_REQUIRED_FOR_REVIEW"
      );
    }

    const confirmAgeV4745 =
      ageDecisionV4745 === "CONFIRM";


    // ALO_V1117_ATOMIC_ROW_VERSION
    // Vergleich innerhalb derselben Transaktion und Zeilensperre.
    const expectedRowVersion = input.expectedRowVersion;

    if (expectedRowVersion != null) {
      if (
        !previous ||
        String(previous.row_version) !==
          String(expectedRowVersion)
      ) {
        throw new Error("PRODUCT_VERSION_CONFLICT");
      }
    }

    if (previous) {
      await client.query(
        `
          INSERT INTO product_versions (
            product_id,
            snapshot,
            changed_by,
            change_source
          )
          VALUES ($1, $2::jsonb, $3, $4)
        `,
        [
          previous.id,
          JSON.stringify(previous),
          cleanText(input.reviewedBy),
          cleanText(input.sourceType) ?? "staff_app",
        ]
      );
    }

    const result =
      await client.query<ProductMasterRecord>(
        `
          INSERT INTO products (
            barcode,
            title,
            age_requirement,
            age_requirement_reviewed_at,
            brand,
            product_name,
            flavor,
            unit_size,
            net_weight,
            manufacturer,
            traces,
            serving_size,
            serving_recommendation,
            caffeine,
            category,
            subcategory,
            country,
            short_description,
            description_html,
            ingredients,
            allergens,
            nutrition,
            nutrition_per_100,
            dietary,
            tags,
            search_keywords,
            seo_title,
            seo_description,
            vendor,
            product_type,
            confidence,
            field_confidence,
            warnings,
            review_status,
            reviewed_by,
            reviewed_at,
            source_type,
            source_data,
            ai_draft,
            updated_at
          )
          VALUES (
            $1,$2,COALESCE($3::text, 'NONE'),
            CASE WHEN $4::boolean THEN NOW() ELSE NULL END,
            $5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,
            $15,$16,$17,$18,$19,$20,$21,$22,$23::jsonb,
            $24::jsonb,$25::jsonb,$26::jsonb,$27,$28,$29,
            $30,$31::double precision,$32::jsonb,
            $33::jsonb,'REVIEWED',$34,NOW(),$35,$36::jsonb,$37::jsonb,NOW()
          )

          ON CONFLICT (barcode)
          -- ALO_V1115_PRESERVE_EXISTING_COLUMNS

          DO UPDATE SET
            title = EXCLUDED.title,
            age_requirement =
              CASE
                WHEN $3::text IS NULL
                  THEN products.age_requirement
                ELSE EXCLUDED.age_requirement
              END,
            age_requirement_reviewed_at =
              CASE
                WHEN $4::boolean
                  THEN NOW()
                ELSE products.age_requirement_reviewed_at
              END,
            brand = COALESCE(NULLIF(BTRIM(EXCLUDED.brand), ''), products.brand),
            product_name = COALESCE(NULLIF(BTRIM(EXCLUDED.product_name), ''), products.product_name),
            flavor = COALESCE(NULLIF(BTRIM(EXCLUDED.flavor), ''), products.flavor),
            unit_size = COALESCE(NULLIF(BTRIM(EXCLUDED.unit_size), ''), products.unit_size),
            net_weight = COALESCE(NULLIF(BTRIM(EXCLUDED.net_weight), ''), products.net_weight),
            manufacturer = COALESCE(NULLIF(BTRIM(EXCLUDED.manufacturer), ''), products.manufacturer),
            traces = CASE WHEN EXCLUDED.traces IS NULL OR EXCLUDED.traces IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb) THEN products.traces ELSE EXCLUDED.traces END,
            serving_size = COALESCE(NULLIF(BTRIM(EXCLUDED.serving_size), ''), products.serving_size),
            serving_recommendation = COALESCE(NULLIF(BTRIM(EXCLUDED.serving_recommendation), ''), products.serving_recommendation),
            caffeine = COALESCE(NULLIF(BTRIM(EXCLUDED.caffeine), ''), products.caffeine),
            category = COALESCE(NULLIF(BTRIM(EXCLUDED.category), ''), products.category),
            subcategory = COALESCE(NULLIF(BTRIM(EXCLUDED.subcategory), ''), products.subcategory),
            country = COALESCE(NULLIF(BTRIM(EXCLUDED.country), ''), products.country),
            short_description = COALESCE(NULLIF(BTRIM(EXCLUDED.short_description), ''), products.short_description),
            description_html = COALESCE(NULLIF(BTRIM(EXCLUDED.description_html), ''), products.description_html),
            ingredients = COALESCE(NULLIF(BTRIM(EXCLUDED.ingredients), ''), products.ingredients),
            allergens = COALESCE(NULLIF(BTRIM(EXCLUDED.allergens), ''), products.allergens),
            nutrition = COALESCE(NULLIF(BTRIM(EXCLUDED.nutrition), ''), products.nutrition),
            nutrition_per_100 = CASE WHEN EXCLUDED.nutrition_per_100 IS NULL OR EXCLUDED.nutrition_per_100 IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb) THEN products.nutrition_per_100 ELSE EXCLUDED.nutrition_per_100 END,
            dietary = CASE WHEN EXCLUDED.dietary IS NULL OR EXCLUDED.dietary IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb) THEN products.dietary ELSE EXCLUDED.dietary END,
            tags = CASE WHEN EXCLUDED.tags IS NULL OR EXCLUDED.tags IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb) THEN products.tags ELSE EXCLUDED.tags END,
            search_keywords = CASE WHEN EXCLUDED.search_keywords IS NULL OR EXCLUDED.search_keywords IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb) THEN products.search_keywords ELSE EXCLUDED.search_keywords END,
            seo_title = COALESCE(NULLIF(BTRIM(EXCLUDED.seo_title), ''), products.seo_title),
            seo_description = COALESCE(NULLIF(BTRIM(EXCLUDED.seo_description), ''), products.seo_description),
            vendor = COALESCE(NULLIF(BTRIM(EXCLUDED.vendor), ''), products.vendor),
            product_type = COALESCE(NULLIF(BTRIM(EXCLUDED.product_type), ''), products.product_type),
            confidence = COALESCE(EXCLUDED.confidence, products.confidence),
            field_confidence = CASE WHEN EXCLUDED.field_confidence IS NULL OR EXCLUDED.field_confidence IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb) THEN products.field_confidence ELSE EXCLUDED.field_confidence END,
            warnings = CASE WHEN EXCLUDED.warnings IS NULL OR EXCLUDED.warnings IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb) THEN products.warnings ELSE EXCLUDED.warnings END,
            review_status = EXCLUDED.review_status,
            reviewed_by = EXCLUDED.reviewed_by,
            reviewed_at = EXCLUDED.reviewed_at,
            source_type = EXCLUDED.source_type,
            source_data = CASE WHEN EXCLUDED.source_data IS NULL OR EXCLUDED.source_data IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb) THEN products.source_data ELSE EXCLUDED.source_data END,
            ai_draft = CASE WHEN EXCLUDED.ai_draft IS NULL OR EXCLUDED.ai_draft IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb) THEN products.ai_draft ELSE EXCLUDED.ai_draft END,
            updated_at = NOW()

          RETURNING *
        `,
        [
          barcode,
          title,
          confirmAgeV4745
            ? input.ageRequirement ?? null
            : null,
          confirmAgeV4745,
          cleanText(input.brand),
          cleanText(input.productName),
          cleanText(input.flavor),
          cleanText(input.unitSize),
          cleanText(input.netWeight),
          cleanText(input.manufacturer),
          JSON.stringify(cleanArray(input.traces)),
          cleanText(input.servingSize),
          cleanText(input.servingRecommendation),
          typeof input.caffeine === "number" &&
            Number.isFinite(input.caffeine)
              ? String(input.caffeine)
              : cleanText(input.caffeine),
          cleanText(input.category),
          cleanText(input.subcategory),
          cleanText(input.country),
          cleanText(input.shortDescription),
          cleanText(input.descriptionHtml),
          cleanText(input.ingredients),
          Array.isArray(input.allergens)
              ? cleanArray(input.allergens).join(", ") || null
              : cleanText(input.allergens),
          cleanText(input.nutrition),
          JSON.stringify(input.nutritionPer100 ?? {}),
          JSON.stringify(input.dietary ?? {}),
          JSON.stringify(cleanArray(input.tags)),
          JSON.stringify(cleanArray(input.searchKeywords)),
          cleanText(input.seoTitle),
          cleanText(input.seoDescription),
          cleanText(input.vendor),
          cleanText(input.productType),
          typeof input.confidence === "number"
            ? input.confidence
            : null,
          JSON.stringify(input.fieldConfidence ?? {}),
          JSON.stringify(cleanArray(input.warnings)),
          cleanText(input.reviewedBy),
          cleanText(input.sourceType) ?? "staff_app",
          JSON.stringify(input.sourceData ?? {}),
          JSON.stringify(input.aiDraft ?? {}),
        ]
      );

      // ALO_V1114B_COMMERCE_AND_TYPES
      // ALO_V1107_CANONICAL_PRODUCT_DATA
      // Spalten und JSON-Produktzustand atomar speichern.
      // Andere JSON-Eigenschaften bleiben erhalten.
      const canonicalResult =
        await client.query<ProductMasterRecord>(
          `
            UPDATE products
            SET product_data =
              (
                CASE
                  WHEN jsonb_typeof(product_data) = 'object'
                    THEN product_data
                  ELSE '{}'::jsonb
                END
              ) || (
                -- ALO_V1108_NONEMPTY_JSON_GUARD
                -- Nur ausgefüllte Werte übernehmen.
                SELECT COALESCE(
                  jsonb_object_agg(key, value),
                  '{}'::jsonb
                )
                FROM jsonb_each(jsonb_build_object(
              'title', title,
              'barcode', barcode,
              'brand', brand,
              'productName', product_name,
              'flavor', flavor,
              'unitSize', unit_size,
              'netWeight', net_weight,
              'manufacturer', manufacturer,
              'traces', traces,
              'servingSize', serving_size,
              'servingRecommendation', serving_recommendation,
              'caffeine', caffeine,
              'category', category,
              'subcategory', subcategory,
              'country', country,
              'shortDescription', short_description,
              'descriptionHtml', description_html,
              'ingredients', ingredients,
              'allergens', allergens,
              'nutrition', nutrition,
              'nutritionPer100', nutrition_per_100,
              'dietary', dietary,
              'tags', tags,
              'searchKeywords', search_keywords,
              'seoTitle', seo_title,
              'seoDescription', seo_description,
              'vendor', vendor,
              'productType', product_type,
              'confidence', confidence,
              'fieldConfidence', field_confidence,
              'warnings', warnings,
              'commerce', $2::jsonb
                )) AS fields(key, value)
                WHERE value NOT IN (
                  'null'::jsonb,
                  '""'::jsonb,
                  '[]'::jsonb,
                  '{}'::jsonb
                )
              )
              || CASE
                WHEN $3::boolean
                  THEN jsonb_build_object(
                    'profileCandidate',
                    $4::jsonb
                  )
                ELSE '{}'::jsonb
              END
            WHERE id = $1
            RETURNING *, xmin::text AS row_version
          `,
          [
            result.rows[0].id,
            JSON.stringify(input.commerce ?? null),
            profileProvidedV4481,
            JSON.stringify(profileCandidateV4481),
          ]
        );

      if (canonicalResult.rowCount !== 1) {
        throw new Error("PRODUCT_DATA_SYNC_FAILED");
      }

      await client.query("COMMIT");

      return canonicalResult.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
