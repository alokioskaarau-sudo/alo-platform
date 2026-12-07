export const INVENTORY_VERSION = "V4741A";

export const INVENTORY_LOCATIONS = [
  "aarau",
  "olten",
  "online"
] as const;

export type InventoryLocation =
  typeof INVENTORY_LOCATIONS[number];

export type InventoryState =
  | "IN_STOCK"
  | "OUT_OF_STOCK"
  | "UNKNOWN"
  | "INVALID"
  | "CONFLICT"
  | "STALE";

export type InventorySourceRow = {
  product_id: string | number;
  store_id: string;
  exact_quantity: unknown;
  updated_at: unknown;
};

export type LocationEvidence = {
  location: InventoryLocation;
  quantity: number | null;
  state: InventoryState;
  updatedAt: string | null;
  verified: boolean;
  available: boolean | null;
};

const MAX_AGE_MS =
  7 * 24 * 60 * 60 * 1000;

function parseQuantity(
  value: unknown
): number | null {

  if (
    typeof value !== "number" &&
    typeof value !== "string"
  ) {
    return null;
  }

  if (
    typeof value === "string" &&
    !/^\d+$/.test(value.trim())
  ) {
    return null;
  }

  const n = Number(value);

  return Number.isSafeInteger(n) &&
    n >= 0
      ? n
      : null;
}

function parseTimestamp(
  value: unknown
): number {

  if (value instanceof Date) {
    return value.getTime();
  }

  if (typeof value !== "string") {
    return NaN;
  }

  return Date.parse(value);
}

export function evaluateLocationInventory(
  location: InventoryLocation,
  rows: InventorySourceRow[],
  now = Date.now(),
  maxAgeMs = MAX_AGE_MS
): LocationEvidence {

  const result = (
    state: InventoryState,
    quantity: number | null = null,
    updatedAt: string | null = null
  ): LocationEvidence => ({

    location,

    quantity,

    state,

    updatedAt,

    verified:
      state === "IN_STOCK" ||
      state === "OUT_OF_STOCK",

    available:
      state === "IN_STOCK"
        ? true
        : state === "OUT_OF_STOCK"
          ? false
          : null

  });

  if (
    !Number.isFinite(now) ||
    !Number.isFinite(maxAgeMs) ||
    maxAgeMs < 0
  ) {
    throw Error("INVALID_INVENTORY_CLOCK");
  }

  const matches = rows.filter(
    row =>
      String(row.store_id)
        .trim()
        .toLowerCase() === location
  );

  if (matches.length === 0) {

    return result("UNKNOWN");

  }

  if (matches.length !== 1) {

    return result("CONFLICT");

  }

  const row = matches[0];

  if (
    row.exact_quantity === null ||
    row.exact_quantity === undefined
  ) {

    return result("UNKNOWN");

  }

  const quantity =
    parseQuantity(row.exact_quantity);

  if (quantity === null) {

    return result("INVALID");

  }

  const timestamp =
    parseTimestamp(row.updated_at);

  if (
    !Number.isFinite(timestamp) ||
    timestamp > now
  ) {

    return result("INVALID",quantity);

  }

  const updatedAt =
    new Date(timestamp).toISOString();

  if (now - timestamp > maxAgeMs) {

    return result(
      "STALE",
      quantity,
      updatedAt
    );

  }

  return result(
    quantity > 0
      ? "IN_STOCK"
      : "OUT_OF_STOCK",

    quantity,

    updatedAt
  );

}

export function analyzeProductInventory(
  coreId: string | number | null,
  rows: InventorySourceRow[],
  now = Date.now()
) {

  const id = coreId == null
    ? ""
    : String(coreId).trim();

  const linked = id
    ? rows.filter(
        row =>
          String(row.product_id).trim() === id
      )
    : [];

  const locations =
    INVENTORY_LOCATIONS.map(
      location =>
        evaluateLocationInventory(
          location,
          linked,
          now
        )
    );

  const locationVerified =
    locations.every(
      location => location.verified
    );

  const candidateTotal =
    locations.reduce(
      (sum, location) =>
        sum + (location.quantity ?? 0),
      0
    );

  return {

    version: INVENTORY_VERSION,

    coreId: id || null,

    source: "ALO_CORE_RECORDED_STOCK",

    locations,

    locationVerified,

    totalQuantity:
      locationVerified &&
      Number.isSafeInteger(candidateTotal)
        ? candidateTotal
        : null,

    availableAtAnyLocation:
      locations.some(
        location => location.available === true
      )
        ? true
        : locationVerified
          ? false
          : null,

    unknownLocations:
      locations.filter(
        location => !location.verified
      ).length,

    automaticWriteAllowed:false,

    deliveryAvailabilityVerified:false

  };

}
