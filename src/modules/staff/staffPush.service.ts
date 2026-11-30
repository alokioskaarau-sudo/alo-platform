import {
  db as pushDbV4134
} from "../../database/db.js";

import {
  claimStaffPushEvent,
  getActiveStaffPushTokens,
  markStaffPushEventFailed,
  markStaffPushEventSent,
} from "../../database/staffPush.js";

type NewOrderPushInput = {
  orderId: string;
  orderName: string;
  totalAmount?: string | null;
  currency?: string | null;
};

function moneyText(
  amount?: string | null,
  currency?: string | null
) {
  if (!amount) {
    return "";
  }

  const cleanCurrency =
    String(currency ?? "CHF")
      .trim()
      .toUpperCase();

  return ` · ${cleanCurrency} ${amount}`;
}

export async function sendNewOrderStaffPush(
  input: NewOrderPushInput
) {
  const eventKey =
    `NEW_PAID_ORDER:${input.orderId}`;

  const claimed =
    await claimStaffPushEvent(
      eventKey,
      "NEW_PAID_ORDER",
      input.orderId
    );

  if (!claimed) {
    return {
      sent: false,
      duplicate: true,
      recipients: 0,
    };
  }

  try {
    // ALO_NOW_V4134_TARGETED_PAYMENT_PUSH

    const deliveryResult =
      await pushDbV4134.query(`
        SELECT
          assigned_driver_user_id::text AS driver_id,
          fulfillment_workspace
        FROM public.alo_now_deliveries
        WHERE shopify_order_id=$1
        LIMIT 1
      `,[input.orderId]);

    const aloDelivery=deliveryResult.rows[0];

    const assignedDriverId=
      aloDelivery?.driver_id ?? null;

    let tokens =
      await getActiveStaffPushTokens();

    if(aloDelivery){

      if(assignedDriverId){

        tokens=tokens.filter(
          token=>String(token.staff_user_id)===assignedDriverId
        );

      }else{

        const eligible=await pushDbV4134.query(`
          SELECT d.staff_user_id::text AS driver_id
          FROM public.alo_driver_profiles d
          JOIN public.staff_users u
            ON u.id=d.staff_user_id
          WHERE u.active=TRUE
            AND d.approved=TRUE
            AND d.availability_status='ONLINE'
            AND d.last_seen_at >
              NOW()-INTERVAL '8 hours'
            AND (
              d.home_workspace='ONLINE'
              OR d.home_workspace=$1
            )
        `,[aloDelivery.fulfillment_workspace]);

        const ids=new Set(
          eligible.rows.map(row=>row.driver_id)
        );

        tokens=tokens.filter(
          token=>ids.has(String(token.staff_user_id))
        );

      }
    }

    if (tokens.length === 0) {
      await markStaffPushEventFailed(
        eventKey,
        "NO_ACTIVE_PUSH_TOKENS"
      );

      return {
        sent: false,
        duplicate: false,
        recipients: 0,
      };
    }

    const messages =
      tokens.map((token: any) => ({
        to: token.expo_push_token,
        sound: "default",
        title: assignedDriverId
          ? "ALO NOW · Zahlung eingegangen"
          : aloDelivery
          ? "ALO NOW · Neue Lieferung"
          : "Neue Bestellung",
        body:
          `${input.orderName}` +
          moneyText(
            input.totalAmount,
            input.currency
          ),
        data: {
          type: "NEW_ORDER",
          orderId: input.orderId,
          orderName: input.orderName,
          screen: "order",
          ...(aloDelivery
            ? {
                channel:"ALO_NOW",
                purpose:assignedDriverId
                  ? "PACK_ORDER"
                  : "DELIVERY_AVAILABLE"
              }
            : {}),
        },
        priority: "high",
        channelId: "orders",
      }));

    const response =
      await fetch(
        "https://exp.host/--/api/v2/push/send",
        {
          method: "POST",
          headers: {
            Accept:
              "application/json",
            "Accept-Encoding":
              "gzip, deflate",
            "Content-Type":
              "application/json",
          },
          body:
            JSON.stringify(messages),
        }
      );

    const responseText =
      await response.text();

    if (!response.ok) {
      throw new Error(
        `Expo Push ${response.status}: ${responseText}`
      );
    }

    let payload: any = null;

    try {
      payload =
        JSON.parse(responseText);
    } catch {
      throw new Error(
        "Expo Push Antwort ist kein JSON."
      );
    }

    const tickets =
      Array.isArray(payload?.data)
        ? payload.data
        : [];

    const ticketErrors =
      tickets.filter(
        (ticket: any) =>
          ticket?.status === "error"
      );

    if (ticketErrors.length > 0) {
      console.error(
        "EXPO PUSH TICKET ERRORS",
        ticketErrors
      );
    }

    await markStaffPushEventSent(
      eventKey
    );

    return {
      sent: true,
      duplicate: false,
      recipients:
        messages.length,
      ticketErrors:
        ticketErrors.length,
    };
  } catch (error: any) {
    await markStaffPushEventFailed(
      eventKey,
      error?.message ??
        String(error)
    );

    throw error;
  }
}
