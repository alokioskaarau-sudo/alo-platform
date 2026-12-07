import { db } from "./db.js";

export type AloNowDeliveryStatus =
  | "WAITING_FOR_DRIVER"
  | "DRIVER_ASSIGNED"
  | "READY_FOR_PICKUP"
  | "PICKED_UP"
  | "ON_THE_WAY"
  | "DELIVERED"
  | "CANCELLED";

export type AloNowWorkspace =
  | "AARAU"
  | "OLTEN"
  | "ONLINE";

export type AloNowAgeRequirement =
  | "NONE"
  | "AGE_16"
  | "AGE_18";

export type AloNowAgeVerificationStatus =
  | "NOT_REQUIRED"
  | "PENDING"
  | "VERIFIED_ONLINE"
  | "VERIFIED_AT_HANDOFF";

export type AloNowAgeVerificationMethod =
  | "ONLINE_IDENTITY"
  | "ID_CHECK";

export type AloNowDelivery = {
  id: string;
  shopify_order_id: string;
  shopify_order_name: string;
  fulfillment_workspace: AloNowWorkspace;
  delivery_status: AloNowDeliveryStatus;
  assigned_driver_user_id: string | null;
  requires_age_check: boolean;
  age_requirement: AloNowAgeRequirement;
  age_verification_status:
    AloNowAgeVerificationStatus;
  age_verification_method:
    AloNowAgeVerificationMethod | null;
  age_verified_at: Date | null;
  age_verified_by_driver_user_id:
    string | null;
  temperature_class:
    | "AMBIENT"
    | "CHILLED"
    | "FROZEN";
  service_priority: number;
  promised_delivery_at: Date | null;
  estimated_delivery_at: Date | null;
  assigned_at: Date | null;
  ready_for_pickup_at: Date | null;
  picked_up_at: Date | null;
  on_the_way_at: Date | null;
  delivered_at: Date | null;
  cancelled_at: Date | null;
  version: number;
  created_at: Date;
  updated_at: Date;
};

export async function getAloNowDelivery(
  shopifyOrderId: string
): Promise<AloNowDelivery | null> {
  const result =
    await db.query<AloNowDelivery>(
      `
        SELECT
          id,
          shopify_order_id,
          shopify_order_name,
          fulfillment_workspace,
          delivery_status,
          assigned_driver_user_id,
          requires_age_check,
          age_requirement,
          age_verification_status,
          age_verification_method,
          age_verified_at,
          age_verified_by_driver_user_id,
          temperature_class,
          service_priority,
          promised_delivery_at,
          estimated_delivery_at,
          assigned_at,
          ready_for_pickup_at,
          picked_up_at,
          on_the_way_at,
          delivered_at,
          cancelled_at,
          version,
          created_at,
          updated_at
        FROM alo_now_deliveries
        WHERE shopify_order_id = $1
        LIMIT 1
      `,
      [shopifyOrderId]
    );

  return result.rows[0] ?? null;
}

export async function ensureAloNowDelivery(
  shopifyOrderId: string,
  shopifyOrderName: string,
  fulfillmentWorkspace: AloNowWorkspace = "ONLINE",
  requiresAgeCheck = false,
  ageRequirement: AloNowAgeRequirement =
    requiresAgeCheck ? "AGE_18" : "NONE",
  matchedAloNowRequest = false
): Promise<AloNowDelivery> {
  // ALO_NOW_V3988_PAID_DRIVER_HANDOVER
  const result =
    await db.query<AloNowDelivery>(
      `
        INSERT INTO alo_now_deliveries (
          shopify_order_id,
          shopify_order_name,
          fulfillment_workspace,
          requires_age_check,
          age_requirement,
          age_verification_status,
          assigned_driver_user_id,
          delivery_status,
          assigned_at
        )
        SELECT
          $1,
          $2,
          $3,
          $4,
          $5,
          CASE
            WHEN $5 = 'NONE'
              THEN 'NOT_REQUIRED'
            ELSE 'PENDING'
          END,
          CASE WHEN $6::boolean
            THEN binding.driver_user_id::bigint
            ELSE NULL::bigint
          END,
          CASE
            WHEN $6::boolean
              AND binding.driver_user_id IS NOT NULL
            THEN 'DRIVER_ASSIGNED'
            ELSE 'WAITING_FOR_DRIVER'
          END,
          CASE
            WHEN $6::boolean
              AND binding.driver_user_id IS NOT NULL
            THEN NOW()
            ELSE NULL
          END
        FROM (SELECT 1) seed
        LEFT JOIN LATERAL (
          SELECT r.id, r.driver_user_id
          FROM public.alo_now_order_requests r
          JOIN public.alo_now_payment_states pay
            ON pay.request_id = r.id
          JOIN public.alo_now_merchant_acceptances m
            ON m.request_id = r.id
          WHERE $6::boolean
            AND pay.shopify_order_id = $1
            AND pay.phase = 'PAYMENT_CONFIRMED'
            AND pay.payment_method = 'ONLINE'
            AND r.archived_at IS NULL
            AND r.workspace = $3
            AND (
              (
                r.status = 'DRIVER_ACCEPTED'
                AND r.driver_user_id IS NOT NULL
                AND m.fulfillment_method = 'ASSIGNED_DRIVER'
                AND m.assigned_driver_id::text =
                    r.driver_user_id::text
              )
              OR (
                r.status = 'CONTACTED'
                AND r.driver_user_id IS NULL
                AND m.fulfillment_method = 'INTERNAL_DELIVERY'
              )
            )
            AND (
              SELECT COUNT(*)
              FROM public.alo_now_payment_states other
              WHERE other.shopify_order_id = $1
            ) = 1
        ) binding ON TRUE
        WHERE NOT $6::boolean
           OR binding.id IS NOT NULL
        ON CONFLICT (shopify_order_id)
        DO UPDATE SET
          shopify_order_name =
            EXCLUDED.shopify_order_name,
          fulfillment_workspace =
            EXCLUDED.fulfillment_workspace,
          requires_age_check =
            alo_now_deliveries.requires_age_check
            OR EXCLUDED.requires_age_check,
          age_requirement =
            CASE
              WHEN
                alo_now_deliveries.age_requirement =
                  'AGE_18'
                OR EXCLUDED.age_requirement =
                  'AGE_18'
                THEN 'AGE_18'
              WHEN
                alo_now_deliveries.age_requirement =
                  'AGE_16'
                OR EXCLUDED.age_requirement =
                  'AGE_16'
                THEN 'AGE_16'
              ELSE 'NONE'
            END,
          age_verification_status =
            CASE
              WHEN
                alo_now_deliveries.age_verification_status
                  IN (
                    'VERIFIED_ONLINE',
                    'VERIFIED_AT_HANDOFF'
                  )
                THEN
                  alo_now_deliveries.age_verification_status
              WHEN
                alo_now_deliveries.age_requirement <>
                  'NONE'
                OR EXCLUDED.age_requirement <>
                  'NONE'
                THEN 'PENDING'
              ELSE 'NOT_REQUIRED'
            END,
          assigned_driver_user_id =
            COALESCE(
              alo_now_deliveries.assigned_driver_user_id,
              EXCLUDED.assigned_driver_user_id
            ),
          delivery_status =
            CASE
              WHEN alo_now_deliveries.delivery_status =
                   'WAITING_FOR_DRIVER'
               AND EXCLUDED.assigned_driver_user_id IS NOT NULL
              THEN 'DRIVER_ASSIGNED'
              ELSE alo_now_deliveries.delivery_status
            END,
          assigned_at =
            COALESCE(
              alo_now_deliveries.assigned_at,
              EXCLUDED.assigned_at
            ),
          updated_at = NOW()
        WHERE NOT $6::boolean
           OR (
             alo_now_deliveries.fulfillment_workspace =
               EXCLUDED.fulfillment_workspace
             AND (
               EXCLUDED.assigned_driver_user_id IS NULL
               OR (
                 alo_now_deliveries.assigned_driver_user_id IS NULL
                 AND alo_now_deliveries.delivery_status =
                     'WAITING_FOR_DRIVER'
               )
               OR alo_now_deliveries.assigned_driver_user_id =
                  EXCLUDED.assigned_driver_user_id
             )
           )
        RETURNING
          id,
          shopify_order_id,
          shopify_order_name,
          fulfillment_workspace,
          delivery_status,
          assigned_driver_user_id,
          requires_age_check,
          age_requirement,
          age_verification_status,
          age_verification_method,
          age_verified_at,
          age_verified_by_driver_user_id,
          temperature_class,
          service_priority,
          promised_delivery_at,
          estimated_delivery_at,
          assigned_at,
          ready_for_pickup_at,
          picked_up_at,
          on_the_way_at,
          delivered_at,
          cancelled_at,
          version,
          created_at,
          updated_at
      `,
      [
        shopifyOrderId,
        shopifyOrderName,
        fulfillmentWorkspace,
        requiresAgeCheck || ageRequirement !== "NONE",
        ageRequirement,
        matchedAloNowRequest,
      ]
    );

  if (result.rows.length !== 1) {
    throw new Error("ALO_NOW_PAID_DELIVERY_BINDING_CONFLICT");
  }

  return result.rows[0];
}

export type ClaimAloNowDeliveryResult =
  | {
      ok: true;
      delivery: AloNowDelivery;
      alreadyAssignedToMe: boolean;
    }
  | {
      ok: false;
      reason:
        | "ALREADY_ASSIGNED"
        | "DRIVER_NOT_AVAILABLE"
        | "NOT_AVAILABLE";
      delivery: AloNowDelivery | null;
    };

export async function claimAloNowDelivery(
  shopifyOrderId: string,
  staffUserId: string
): Promise<ClaimAloNowDeliveryResult> {
  const client =
    await db.connect();

  try {
    await client.query("BEGIN");

    const driverResult =
      await client.query<{
        staff_user_id: string;
        approved: boolean;
        availability_status:
          | "OFFLINE"
          | "ONLINE";
        max_active_deliveries: number;
        home_workspace: AloNowWorkspace;
      }>(
        `
          SELECT
            staff_user_id,
            approved,
            availability_status,
            max_active_deliveries,
            home_workspace
          FROM alo_driver_profiles
          WHERE staff_user_id = $1
          FOR UPDATE
        `,
        [staffUserId]
      );

    const driver =
      driverResult.rows[0];

    const deliveryResult =
      await client.query<AloNowDelivery>(
        `
          SELECT
            id,
            shopify_order_id,
            shopify_order_name,
            fulfillment_workspace,
            delivery_status,
            assigned_driver_user_id,
            requires_age_check,
          age_requirement,
          age_verification_status,
          age_verification_method,
          age_verified_at,
          age_verified_by_driver_user_id,
            temperature_class,
            service_priority,
            promised_delivery_at,
            estimated_delivery_at,
            assigned_at,
            ready_for_pickup_at,
            picked_up_at,
            on_the_way_at,
            delivered_at,
            cancelled_at,
            version,
            created_at,
            updated_at
          FROM alo_now_deliveries
          WHERE shopify_order_id = $1
          FOR UPDATE
        `,
        [shopifyOrderId]
      );

    const delivery =
      deliveryResult.rows[0];

    if (!delivery) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "NOT_AVAILABLE",
        delivery: null,
      };
    }

    if (
      delivery.assigned_driver_user_id ===
        staffUserId &&
      (
        delivery.delivery_status ===
          "DRIVER_ASSIGNED" ||
        delivery.delivery_status ===
          "READY_FOR_PICKUP" ||
        delivery.delivery_status ===
          "PICKED_UP" ||
        delivery.delivery_status ===
          "ON_THE_WAY"
      )
    ) {
      await client.query("COMMIT");

      return {
        ok: true,
        delivery,
        alreadyAssignedToMe: true,
      };
    }

    if (
      !driver ||
      !driver.approved ||
      driver.availability_status !==
        "ONLINE" ||
      (
        driver &&
        driver.home_workspace !== "ONLINE" &&
        delivery.fulfillment_workspace !==
          driver.home_workspace
      )
    ) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason:
          "DRIVER_NOT_AVAILABLE",
        delivery,
      };
    }

    if (
      delivery.delivery_status !==
        "WAITING_FOR_DRIVER" ||
      delivery.assigned_driver_user_id !==
        null
    ) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "ALREADY_ASSIGNED",
        delivery,
      };
    }

    const activeResult =
      await client.query<{
        active_count: number;
      }>(
        `
          SELECT
            COUNT(*)::INTEGER AS active_count
          FROM alo_now_deliveries
          WHERE
            assigned_driver_user_id = $1
            AND delivery_status IN (
              'DRIVER_ASSIGNED',
              'READY_FOR_PICKUP',
              'PICKED_UP',
              'ON_THE_WAY'
            )
        `,
        [staffUserId]
      );

    const activeCount =
      Number(
        activeResult.rows[0]
          ?.active_count ?? 0
      );

    if (
      activeCount >=
      driver.max_active_deliveries
    ) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason:
          "DRIVER_NOT_AVAILABLE",
        delivery,
      };
    }

    const claimResult =
      await client.query<AloNowDelivery>(
        `
          UPDATE alo_now_deliveries
          SET
            assigned_driver_user_id = $2,
            delivery_status =
              'DRIVER_ASSIGNED',
            assigned_at =
              COALESCE(
                assigned_at,
                NOW()
              ),
            version = version + 1,
            updated_at = NOW()
          WHERE
            shopify_order_id = $1
            AND delivery_status =
              'WAITING_FOR_DRIVER'
            AND assigned_driver_user_id
              IS NULL
          RETURNING
            id,
            shopify_order_id,
            shopify_order_name,
            fulfillment_workspace,
            delivery_status,
            assigned_driver_user_id,
            requires_age_check,
          age_requirement,
          age_verification_status,
          age_verification_method,
          age_verified_at,
          age_verified_by_driver_user_id,
            temperature_class,
            service_priority,
            promised_delivery_at,
            estimated_delivery_at,
            assigned_at,
            ready_for_pickup_at,
            picked_up_at,
            on_the_way_at,
            delivered_at,
            cancelled_at,
            version,
            created_at,
            updated_at
        `,
        [
          shopifyOrderId,
          staffUserId,
        ]
      );

    const claimed =
      claimResult.rows[0];

    if (!claimed) {
      throw new Error(
        "ALO_NOW_CLAIM_FAILED_AFTER_LOCK"
      );
    }

    await client.query(
      `
        UPDATE alo_driver_profiles
        SET
          last_seen_at = NOW(),
          updated_at = NOW()
        WHERE staff_user_id = $1
      `,
      [staffUserId]
    );

    await client.query("COMMIT");

    return {
      ok: true,
      delivery: claimed,
      alreadyAssignedToMe: false,
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
    }

    throw error;
  } finally {
    client.release();
  }
}

export type CompleteAloNowDeliveryResult =
  | {
      ok: true;
      delivery: AloNowDelivery;
      alreadyDelivered: boolean;
    }
  | {
      ok: false;
      reason:
        | "NOT_FOUND"
        | "NOT_ASSIGNED_TO_DRIVER"
        | "AGE_VERIFICATION_REQUIRED"
        | "INVALID_STATUS";
      delivery: AloNowDelivery | null;
    };

export async function completeAloNowDelivery(
  shopifyOrderId: string,
  staffUserId: string
): Promise<CompleteAloNowDeliveryResult> {
  const client =
    await db.connect();

  try {
    await client.query("BEGIN");

    const deliveryResult =
      await client.query<AloNowDelivery>(
        `
          SELECT
            id,
            shopify_order_id,
            shopify_order_name,
            fulfillment_workspace,
            delivery_status,
            assigned_driver_user_id,
            requires_age_check,
          age_requirement,
          age_verification_status,
          age_verification_method,
          age_verified_at,
          age_verified_by_driver_user_id,
            temperature_class,
            service_priority,
            promised_delivery_at,
            estimated_delivery_at,
            assigned_at,
            ready_for_pickup_at,
            picked_up_at,
            on_the_way_at,
            delivered_at,
            cancelled_at,
            version,
            created_at,
            updated_at
          FROM alo_now_deliveries
          WHERE shopify_order_id = $1
          FOR UPDATE
        `,
        [shopifyOrderId]
      );

    const delivery =
      deliveryResult.rows[0];

    if (!delivery) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "NOT_FOUND",
        delivery: null,
      };
    }

    if (
      delivery.assigned_driver_user_id !==
      staffUserId
    ) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason:
          "NOT_ASSIGNED_TO_DRIVER",
        delivery,
      };
    }

    if (
      delivery.delivery_status ===
      "DELIVERED"
    ) {
      await client.query("COMMIT");

      return {
        ok: true,
        delivery,
        alreadyDelivered: true,
      };
    }

    if (
      delivery.delivery_status !==
      "ON_THE_WAY"
    ) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "INVALID_STATUS",
        delivery,
      };
    }

    // ALO_V4644_STRICT_DATABASE_COMPLETION
    const ordinaryDelivery =
      delivery.age_requirement === "NONE" &&
      delivery.requires_age_check === false &&
      delivery.age_verification_status === "NOT_REQUIRED";

    const verifiedHandoff =
      ["AGE_16", "AGE_18"].includes(delivery.age_requirement) &&
      delivery.requires_age_check === true &&
      delivery.age_verification_status === "VERIFIED_AT_HANDOFF" &&
      delivery.age_verification_method === "ID_CHECK" &&
      delivery.age_verified_at != null &&
      delivery.age_verified_by_driver_user_id === staffUserId;

    if (!ordinaryDelivery && !verifiedHandoff) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "AGE_VERIFICATION_REQUIRED",
        delivery,
      };
    }

    const completedResult =
      await client.query<AloNowDelivery>(
        `
          UPDATE alo_now_deliveries
          SET
            delivery_status =
              'DELIVERED',
            delivered_at =
              COALESCE(
                delivered_at,
                NOW()
              ),
            version = version + 1,
            updated_at = NOW()
          WHERE
            shopify_order_id = $1
            AND assigned_driver_user_id = $2
            AND delivery_status =
              'ON_THE_WAY'
            AND (
              (
                age_requirement = 'NONE'
                AND requires_age_check = FALSE
                AND age_verification_status = 'NOT_REQUIRED'
              )
              OR (
                age_requirement IN ('AGE_16', 'AGE_18')
                AND requires_age_check = TRUE
                AND age_verification_status = 'VERIFIED_AT_HANDOFF'
                AND age_verification_method = 'ID_CHECK'
                AND age_verified_at IS NOT NULL
                AND age_verified_by_driver_user_id = $2
              )
            )
          RETURNING
            id,
            shopify_order_id,
            shopify_order_name,
            fulfillment_workspace,
            delivery_status,
            assigned_driver_user_id,
            requires_age_check,
          age_requirement,
          age_verification_status,
          age_verification_method,
          age_verified_at,
          age_verified_by_driver_user_id,
            temperature_class,
            service_priority,
            promised_delivery_at,
            estimated_delivery_at,
            assigned_at,
            ready_for_pickup_at,
            picked_up_at,
            on_the_way_at,
            delivered_at,
            cancelled_at,
            version,
            created_at,
            updated_at
        `,
        [
          shopifyOrderId,
          staffUserId,
        ]
      );

    const completed =
      completedResult.rows[0];

    if (!completed) {
      throw new Error(
        "ALO_NOW_COMPLETE_FAILED_AFTER_LOCK"
      );
    }

    await client.query("COMMIT");

    return {
      ok: true,
      delivery: completed,
      alreadyDelivered: false,
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
    }

    throw error;
  } finally {
    client.release();
  }
}

export type VerifyAloNowAgeAtHandoffResult =
  | {
      ok: true;
      delivery: AloNowDelivery;
      alreadyVerified: boolean;
    }
  | {
      ok: false;
      reason:
        | "NOT_FOUND"
        | "NOT_ASSIGNED_TO_DRIVER"
        | "AGE_VERIFICATION_NOT_REQUIRED"
        | "INVALID_STATUS";
      delivery: AloNowDelivery | null;
    };

export async function verifyAloNowAgeAtHandoff(
  shopifyOrderId: string,
  staffUserId: string,
  evidence: {
    birthDate: string;
    originalDocumentChecked: boolean;
    identityMatchesRecipient: boolean;
    documentValid: boolean;
  }
): Promise<VerifyAloNowAgeAtHandoffResult> {
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const result =
      await client.query<AloNowDelivery>(
        `
          SELECT
            id,
            shopify_order_id,
            shopify_order_name,
            fulfillment_workspace,
            delivery_status,
            assigned_driver_user_id,
            requires_age_check,
            age_requirement,
            age_verification_status,
            age_verification_method,
            age_verified_at,
            age_verified_by_driver_user_id,
            temperature_class,
            service_priority,
            promised_delivery_at,
            estimated_delivery_at,
            assigned_at,
            ready_for_pickup_at,
            picked_up_at,
            on_the_way_at,
            delivered_at,
            cancelled_at,
            version,
            created_at,
            updated_at
          FROM alo_now_deliveries
          WHERE shopify_order_id = $1
          FOR UPDATE
        `,
        [shopifyOrderId]
      );

    const delivery = result.rows[0];

    if (!delivery) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "NOT_FOUND",
        delivery: null,
      };
    }

    if (
      delivery.assigned_driver_user_id !==
      staffUserId
    ) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "NOT_ASSIGNED_TO_DRIVER",
        delivery,
      };
    }

    if (delivery.age_requirement === "NONE") {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "AGE_VERIFICATION_NOT_REQUIRED",
        delivery,
      };
    }


    // V1624B_AGE_GUARD
    // Server-controlled Swiss date and delivery requirement.
    // Never persist the birth date.
    const {decideAgeAtHandoffV1623} = await import(
      "../modules/aloNow/aloNowAgeDecision.v1623.js"
    );

    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Zurich",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());

    const datePart = (type: string) =>
      parts.find(p => p.type === type)?.value ?? "";

    const swissToday = [
      datePart("year"),
      datePart("month"),
      datePart("day"),
    ].join("-");

    const decision = decideAgeAtHandoffV1623({
      requirement: delivery.age_requirement,
      birthDate: evidence?.birthDate,
      todaySwissDate: swissToday,
      originalDocumentChecked:
        evidence?.originalDocumentChecked === true,
      identityMatchesRecipient:
        evidence?.identityMatchesRecipient === true,
      documentValid:
        evidence?.documentValid === true,
    });

    if (!decision.allowed ||
        decision.status !== "VERIFIED") {
      throw new Error("AGE_EVIDENCE_REJECTED");
    }
    // ALO_V4631: never reuse another driver's proof or a closed stop.
    if (
      delivery.delivery_status !== "ON_THE_WAY" ||
      delivery.requires_age_check !== true
    ) {
      await client.query("ROLLBACK");
      return {ok:false, reason:"INVALID_STATUS", delivery};
    }

    if (delivery.age_verification_status === "VERIFIED_AT_HANDOFF") {
      if (
        delivery.age_verified_by_driver_user_id !== staffUserId ||
        delivery.age_verification_method !== "ID_CHECK" ||
        delivery.age_verified_at == null
      ) {
        await client.query("ROLLBACK");
        return {ok:false, reason:"INVALID_STATUS", delivery};
      }
      await client.query("COMMIT");
      return {ok:true, delivery, alreadyVerified:true};
    }

    const verifiedResult =
      await client.query<AloNowDelivery>(
        `
          UPDATE alo_now_deliveries
          SET
            age_verification_status =
              'VERIFIED_AT_HANDOFF',
            age_verification_method =
              'ID_CHECK',
            age_verified_at = NOW(),
            age_verified_by_driver_user_id =
              $2,
            version = version + 1,
            updated_at = NOW()
          WHERE
            shopify_order_id = $1
            AND assigned_driver_user_id = $2
            AND delivery_status =
              'ON_THE_WAY'
            AND requires_age_check = TRUE
            AND age_requirement IN (
              'AGE_16',
              'AGE_18'
            )
            AND age_verification_status =
              'PENDING'
          RETURNING
            id,
            shopify_order_id,
            shopify_order_name,
            fulfillment_workspace,
            delivery_status,
            assigned_driver_user_id,
            requires_age_check,
            age_requirement,
            age_verification_status,
            age_verification_method,
            age_verified_at,
            age_verified_by_driver_user_id,
            temperature_class,
            service_priority,
            promised_delivery_at,
            estimated_delivery_at,
            assigned_at,
            ready_for_pickup_at,
            picked_up_at,
            on_the_way_at,
            delivered_at,
            cancelled_at,
            version,
            created_at,
            updated_at
        `,
        [
          shopifyOrderId,
          staffUserId,
        ]
      );

    const verified =
      verifiedResult.rows[0];

    if (!verified) {
      throw new Error(
        "ALO_NOW_AGE_VERIFY_FAILED_AFTER_LOCK"
      );
    }

    await client.query("COMMIT");

    return {
      ok: true,
      delivery: verified,
      alreadyVerified: false,
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
    }

    throw error;
  } finally {
    client.release();
  }
}

export type DriverDeliveryTransitionStatus =
  | "PICKED_UP"
  | "ON_THE_WAY";

export type DriverDeliveryTransitionResult =
  | {
      ok: true;
      delivery: AloNowDelivery;
      alreadyApplied: boolean;
    }
  | {
      ok: false;
      reason:
        | "NOT_FOUND"
        | "NOT_ASSIGNED_TO_DRIVER"
        | "INVALID_STATUS";
      delivery: AloNowDelivery | null;
    };

export async function setAloNowDriverDeliveryStatus(
  shopifyOrderId: string,
  staffUserId: string,
  targetStatus: DriverDeliveryTransitionStatus
): Promise<DriverDeliveryTransitionResult> {
  const expectedCurrentStatus =
    targetStatus === "PICKED_UP"
      ? "READY_FOR_PICKUP"
      : "PICKED_UP";

  const timestampColumn =
    targetStatus === "PICKED_UP"
      ? "picked_up_at"
      : "on_the_way_at";

  const client =
    await db.connect();

  try {
    await client.query("BEGIN");

    const deliveryResult =
      await client.query<AloNowDelivery>(
        `
          SELECT
            id,
            shopify_order_id,
            shopify_order_name,
            fulfillment_workspace,
            delivery_status,
            assigned_driver_user_id,
            requires_age_check,
          age_requirement,
          age_verification_status,
          age_verification_method,
          age_verified_at,
          age_verified_by_driver_user_id,
            temperature_class,
            service_priority,
            promised_delivery_at,
            estimated_delivery_at,
            assigned_at,
            ready_for_pickup_at,
            picked_up_at,
            on_the_way_at,
            delivered_at,
            cancelled_at,
            version,
            created_at,
            updated_at
          FROM alo_now_deliveries
          WHERE shopify_order_id = $1
          FOR UPDATE
        `,
        [shopifyOrderId]
      );

    const delivery =
      deliveryResult.rows[0];

    if (!delivery) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "NOT_FOUND",
        delivery: null,
      };
    }

    if (
      delivery.assigned_driver_user_id !==
      staffUserId
    ) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason:
          "NOT_ASSIGNED_TO_DRIVER",
        delivery,
      };
    }

    if (
      delivery.delivery_status ===
      targetStatus
    ) {
      await client.query("COMMIT");

      return {
        ok: true,
        delivery,
        alreadyApplied: true,
      };
    }

    if (
      delivery.delivery_status !==
      expectedCurrentStatus
    ) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "INVALID_STATUS",
        delivery,
      };
    }

    const result =
      await client.query<AloNowDelivery>(
        `
          UPDATE alo_now_deliveries
          SET
            delivery_status = $3,
            ${timestampColumn} =
              COALESCE(
                ${timestampColumn},
                NOW()
              ),
            version = version + 1,
            updated_at = NOW()
          WHERE
            shopify_order_id = $1
            AND assigned_driver_user_id = $2
            AND delivery_status = $4
          RETURNING
            id,
            shopify_order_id,
            shopify_order_name,
            fulfillment_workspace,
            delivery_status,
            assigned_driver_user_id,
            requires_age_check,
          age_requirement,
          age_verification_status,
          age_verification_method,
          age_verified_at,
          age_verified_by_driver_user_id,
            temperature_class,
            service_priority,
            promised_delivery_at,
            estimated_delivery_at,
            assigned_at,
            ready_for_pickup_at,
            picked_up_at,
            on_the_way_at,
            delivered_at,
            cancelled_at,
            version,
            created_at,
            updated_at
        `,
        [
          shopifyOrderId,
          staffUserId,
          targetStatus,
          expectedCurrentStatus,
        ]
      );

    const updated =
      result.rows[0];

    if (!updated) {
      throw new Error(
        "ALO_NOW_DRIVER_TRANSITION_FAILED_AFTER_LOCK"
      );
    }

    await client.query("COMMIT");

    return {
      ok: true,
      delivery: updated,
      alreadyApplied: false,
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
    }

    throw error;
  } finally {
    client.release();
  }
}

export type MarkAloNowReadyForPickupResult =
  | {
      ok: true;
      delivery: AloNowDelivery;
      alreadyReady: boolean;
    }
  | {
      ok: false;
      reason:
        | "NOT_FOUND"
        | "NO_DRIVER_ASSIGNED"
        | "INVALID_STATUS";
      delivery: AloNowDelivery | null;
    };

export async function markAloNowReadyForPickup(
  shopifyOrderId: string
): Promise<MarkAloNowReadyForPickupResult> {
  const client =
    await db.connect();

  try {
    await client.query("BEGIN");

    const deliveryResult =
      await client.query<AloNowDelivery>(
        `
          SELECT
            id,
            shopify_order_id,
            shopify_order_name,
            fulfillment_workspace,
            delivery_status,
            assigned_driver_user_id,
            requires_age_check,
          age_requirement,
          age_verification_status,
          age_verification_method,
          age_verified_at,
          age_verified_by_driver_user_id,
            temperature_class,
            service_priority,
            promised_delivery_at,
            estimated_delivery_at,
            assigned_at,
            ready_for_pickup_at,
            picked_up_at,
            on_the_way_at,
            delivered_at,
            cancelled_at,
            version,
            created_at,
            updated_at
          FROM alo_now_deliveries
          WHERE shopify_order_id = $1
          FOR UPDATE
        `,
        [shopifyOrderId]
      );

    const delivery =
      deliveryResult.rows[0];

    if (!delivery) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "NOT_FOUND",
        delivery: null,
      };
    }

    if (
      delivery.delivery_status ===
        "READY_FOR_PICKUP" ||
      delivery.delivery_status ===
        "PICKED_UP" ||
      delivery.delivery_status ===
        "ON_THE_WAY" ||
      delivery.delivery_status ===
        "DELIVERED"
    ) {
      await client.query("COMMIT");

      return {
        ok: true,
        delivery,
        alreadyReady: true,
      };
    }

    if (
      !delivery.assigned_driver_user_id
    ) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "NO_DRIVER_ASSIGNED",
        delivery,
      };
    }

    if (
      delivery.delivery_status !==
      "DRIVER_ASSIGNED"
    ) {
      await client.query("ROLLBACK");

      return {
        ok: false,
        reason: "INVALID_STATUS",
        delivery,
      };
    }

    const result =
      await client.query<AloNowDelivery>(
        `
          UPDATE alo_now_deliveries
          SET
            delivery_status =
              'READY_FOR_PICKUP',
            ready_for_pickup_at =
              COALESCE(
                ready_for_pickup_at,
                NOW()
              ),
            version = version + 1,
            updated_at = NOW()
          WHERE
            shopify_order_id = $1
            AND delivery_status =
              'DRIVER_ASSIGNED'
            AND assigned_driver_user_id
              IS NOT NULL
          RETURNING
            id,
            shopify_order_id,
            shopify_order_name,
            fulfillment_workspace,
            delivery_status,
            assigned_driver_user_id,
            requires_age_check,
          age_requirement,
          age_verification_status,
          age_verification_method,
          age_verified_at,
          age_verified_by_driver_user_id,
            temperature_class,
            service_priority,
            promised_delivery_at,
            estimated_delivery_at,
            assigned_at,
            ready_for_pickup_at,
            picked_up_at,
            on_the_way_at,
            delivered_at,
            cancelled_at,
            version,
            created_at,
            updated_at
        `,
        [shopifyOrderId]
      );

    const updated =
      result.rows[0];

    if (!updated) {
      throw new Error(
        "ALO_NOW_READY_FOR_PICKUP_FAILED_AFTER_LOCK"
      );
    }

    await client.query("COMMIT");

    return {
      ok: true,
      delivery: updated,
      alreadyReady: false,
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
    }

    throw error;
  } finally {
    client.release();
  }
}

export async function listAvailableAloNowDeliveriesForDriver(
  staffUserId: string
): Promise<AloNowDelivery[]> {
  const result =
    await db.query<AloNowDelivery>(
      `
        SELECT
          delivery.id,
          delivery.shopify_order_id,
          delivery.shopify_order_name,
          delivery.fulfillment_workspace,
          delivery.delivery_status,
          delivery.assigned_driver_user_id,
          delivery.requires_age_check,
          delivery.temperature_class,
          delivery.service_priority,
          delivery.promised_delivery_at,
          delivery.estimated_delivery_at,
          delivery.assigned_at,
          delivery.ready_for_pickup_at,
          delivery.picked_up_at,
          delivery.on_the_way_at,
          delivery.delivered_at,
          delivery.cancelled_at,
          delivery.version,
          delivery.created_at,
          delivery.updated_at
        FROM alo_now_deliveries delivery
        INNER JOIN alo_driver_profiles driver
          ON driver.staff_user_id = $1
        WHERE
          driver.approved = TRUE
          AND driver.availability_status = 'ONLINE'
          AND delivery.delivery_status =
            'WAITING_FOR_DRIVER'
          AND delivery.assigned_driver_user_id IS NULL
          AND (
            driver.home_workspace = 'ONLINE'
            OR delivery.fulfillment_workspace =
              driver.home_workspace
          )
          AND (
            SELECT COUNT(*)::INTEGER
            FROM alo_now_deliveries active_delivery
            WHERE
              active_delivery.assigned_driver_user_id =
                driver.staff_user_id
              AND active_delivery.delivery_status IN (
                'DRIVER_ASSIGNED',
                'READY_FOR_PICKUP',
                'PICKED_UP',
                'ON_THE_WAY'
              )
          ) < driver.max_active_deliveries
        ORDER BY
          delivery.service_priority DESC,
          delivery.promised_delivery_at ASC NULLS LAST,
          delivery.created_at ASC
      `,
      [staffUserId]
    );

  return result.rows;
}

export async function listActiveAloNowDeliveriesForDriver(
  staffUserId: string
): Promise<AloNowDelivery[]> {
  const result =
    await db.query<AloNowDelivery>(
      `
        SELECT
          id,
          shopify_order_id,
          shopify_order_name,
          fulfillment_workspace,
          delivery_status,
          assigned_driver_user_id,
          requires_age_check,
          age_requirement,
          age_verification_status,
          age_verification_method,
          age_verified_at,
          age_verified_by_driver_user_id,
          temperature_class,
          service_priority,
          promised_delivery_at,
          estimated_delivery_at,
          assigned_at,
          ready_for_pickup_at,
          picked_up_at,
          on_the_way_at,
          delivered_at,
          cancelled_at,
          version,
          created_at,
          updated_at
        FROM alo_now_deliveries
        WHERE
          assigned_driver_user_id = $1
          AND delivery_status IN (
            'DRIVER_ASSIGNED',
            'READY_FOR_PICKUP',
            'PICKED_UP',
            'ON_THE_WAY'
          )
        ORDER BY
          CASE delivery_status
            WHEN 'ON_THE_WAY' THEN 1
            WHEN 'PICKED_UP' THEN 2
            WHEN 'READY_FOR_PICKUP' THEN 3
            WHEN 'DRIVER_ASSIGNED' THEN 4
            ELSE 5
          END,
          promised_delivery_at ASC NULLS LAST,
          assigned_at ASC NULLS LAST,
          created_at ASC
      `,
      [staffUserId]
    );

  return result.rows;
}
