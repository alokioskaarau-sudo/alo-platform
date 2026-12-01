/**
 * ALO NOW V4303
 * Restore original V631 driver tariff.
 * Integer rappen. No booking or payout.
 */

export const ALO_DRIVER_TARIFF_V4303 =
  Object.freeze({
    version: "ALO-DRIVER-V631-RESTORED-V4303",
    currency: "CHF" as const,
    baseRappen: 200,
    rappenPerKm: 70,
    capRappen: 900,
    standardRadiusMetres: 12000
  });

export function quoteDriverCommissionV4303(
  distanceMetres: number
) {

  if (
    !Number.isSafeInteger(distanceMetres) ||
    distanceMetres <= 0
  ) {
    throw new Error(
      "VERIFIED_ROAD_DISTANCE_REQUIRED"
    );
  }

  const tariff = ALO_DRIVER_TARIFF_V4303;

  const cappedDistance =
    Math.min(distanceMetres, 10000);

  const distanceRappen = Math.round(
    cappedDistance * tariff.rappenPerKm / 1000
  );

  const quotedCommissionRappen = Math.min(
    tariff.capRappen,
    tariff.baseRappen + distanceRappen
  );

  return Object.freeze({
    tariffVersion: tariff.version,
    currency: tariff.currency,
    distanceMetres,
    baseRappen: tariff.baseRappen,
    rappenPerKm: tariff.rappenPerKm,
    capRappen: tariff.capRappen,
    quotedCommissionRappen
  });
}
