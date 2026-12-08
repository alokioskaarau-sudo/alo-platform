import {
  classifyTipOrderV4836
} from "../modules/aloNow/aloNowTipIdentity.v4836.js";

import { Router } from "express";

import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

import {
  processPaidShopifyOrder,
} from "../modules/shipping/paidOrderPipeline.service.js";

import {
  createWebhookEvent,
  markWebhookProcessing,
  markWebhookCompleted,
  markWebhookFailed,
} from "../database/shopifyWebhookEvents.js";

import {
  processShopifyProductWebhook,
} from "../services/shopifyProductWebhook.service.js";

import {
  createOrderAlert,
} from "../database/orderAlerts.js";

const router =
  Router();


// ============================================================
// SHOPIFY HMAC
// ============================================================

function verifyShopifyWebhook(
  rawBody: Buffer,
  hmacHeader:
    | string
    | undefined
): boolean {
  if (!hmacHeader) {
    return false;
  }

  const secret =
    process.env
      .SHOPIFY_CLIENT_SECRET;

  if (!secret) {
    throw new Error(
      "SHOPIFY_CLIENT_SECRET fehlt."
    );
  }

  const calculated =
    createHmac(
      "sha256",
      secret
    )
      .update(rawBody)
      .digest();

  let received: Buffer;

  try {
    received =
      Buffer.from(
        hmacHeader,
        "base64"
      );
  } catch {
    return false;
  }

  if (
    received.length !==
    calculated.length
  ) {
    return false;
  }

  return timingSafeEqual(
    received,
    calculated
  );
}


// ============================================================
// PAID ORDER VERARBEITEN
// ============================================================

async function processStoredWebhook(
  eventId: string,
  orderId: string
) {
  try {
    await markWebhookProcessing(
      eventId
    );

    const result =
      await processPaidShopifyOrder(
        orderId
      );

    await markWebhookCompleted(
      eventId
    );

    console.log(
      "Shopify Webhook vollständig verarbeitet:",
      {
        eventId,
        orderId,
        orderName:
          result?.orderName ??
          null,
        skipped:
          result?.skipped ??
          false,
      }
    );

  } catch (error: any) {
    const message =
      error?.message ??
      String(error);

    await markWebhookFailed(
      eventId,
      message
    );

    console.error(
      "Shopify Webhook Verarbeitung fehlgeschlagen:",
      {
        eventId,
        orderId,
        error: message,
      }
    );
  }
}


// ============================================================
// ORDERS / PAID
// ============================================================

router.post(
  "/webhooks/shopify/orders-paid",

  async (req, res) => {
    try {
      const rawBody =
        req.body as Buffer;

      if (
        !Buffer.isBuffer(
          rawBody
        )
      ) {
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "Webhook Raw Body fehlt.",
          });
      }


      // ------------------------------------------------------
      // HMAC
      // ------------------------------------------------------

      const hmac =
        req.get(
          "X-Shopify-Hmac-Sha256"
        );

      if (
        !verifyShopifyWebhook(
          rawBody,
          hmac
        )
      ) {
        console.warn(
          "Ungültiger Shopify Webhook abgelehnt."
        );

        return res
          .status(401)
          .json({
            ok: false,
            error:
              "Invalid Shopify HMAC",
          });
      }


      // ------------------------------------------------------
      // HEADER
      // ------------------------------------------------------

      const topic =
        req.get(
          "X-Shopify-Topic"
        );

      const shop =
        req.get(
          "X-Shopify-Shop-Domain"
        );

      const webhookId =
        req.get(
          "X-Shopify-Webhook-Id"
        );


      // ------------------------------------------------------
      // NUR ORDERS_PAID
      // ------------------------------------------------------

      if (
        topic !== "orders/paid"
      ) {
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "Unexpected webhook topic",
          });
      }


      // ------------------------------------------------------
      // WEBHOOK-ID IST FÜR IDEMPOTENZ PFLICHT
      // ------------------------------------------------------

      if (!webhookId) {
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "Webhook ID fehlt.",
          });
      }


      // ------------------------------------------------------
      // PAYLOAD
      // ------------------------------------------------------

      let payload: any;

      try {
        payload =
          JSON.parse(
            rawBody.toString(
              "utf8"
            )
          );
      } catch {
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "Invalid JSON payload",
          });
      }


      // ------------------------------------------------------
      // ORDER ID
      // ------------------------------------------------------

      const rawOrderId =
        payload
          ?.admin_graphql_api_id ??
        payload?.id;

      if (!rawOrderId) {
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "Order ID fehlt.",
          });
      }

      const orderId =
        String(
          rawOrderId
        );

      const orderName =
        payload?.name
          ? String(
              payload.name
            )
          : null;


      // ------------------------------------------------------
      // WEBHOOK ZUERST IN POSTGRES SPEICHERN
      // ------------------------------------------------------

      const stored =
        await createWebhookEvent({
          webhookId,

          topic,

          shopDomain:
            shop ?? null,

          orderId,

          orderName,
        });


      // ------------------------------------------------------
      // ALO ORDER ALERT
      //
      // Bewusst VOR dem Duplicate-Return:
      // Falls die Alert-Erstellung einmal fehlschlägt und
      // Shopify den Webhook erneut sendet, kann der Alert
      // beim Retry noch erstellt werden.
      //
      // shopify_order_id ist in order_alerts UNIQUE.
      // Dadurch entsteht pro Bestellung maximal ein Alert.
      // ------------------------------------------------------

      // ALO_NOW_V4836D_TIP_ISOLATION
      const tipIdentityV4836 =
        classifyTipOrderV4836(
          payload?.note_attributes
        );

      if(tipIdentityV4836.kind!=="NORMAL"){

        // ALO_NOW_V4836F_TIP_RECONCILIATION
        // No normal order alert or fulfillment.

        try{

          if(
            tipIdentityV4836.kind!=="TIP" ||
            !tipIdentityV4836.reference ||
            process.env.ALO_NOW_TIP_RECONCILIATION_READY
              !=="true"
          ){
            throw new Error("TIP_REVIEW_REQUIRED");
          }

          const {
            reconcileTipPaymentV4836
          }=await import(
            "../modules/aloNow/aloNowTipReconciliation.v4836.js"
          );

          const gid=orderId.startsWith(
            "gid://shopify/Order/"
          )
            ?orderId
            :"gid://shopify/Order/"+orderId;

          await reconcileTipPaymentV4836(
            tipIdentityV4836.reference,
            gid
          );

          await markWebhookCompleted(
            stored.event.id
          );

          return res.status(200).json({
            ok:true,
            received:true,
            tipProcessed:true
          });

        }catch{

          await markWebhookFailed(
            stored.event.id,
            "ALO_NOW_TIP_PAYMENT_REVIEW_REQUIRED"
          );

          return res.status(503).json({
            ok:false,
            received:true,
            persisted:true,
            error:"TIP_PAYMENT_REVIEW_REQUIRED"
          });
        }
      }

      const alertItems =
        Array.isArray(
          payload?.line_items
        )
          ? payload.line_items
              .map(
                (item: any) => ({
                  name:
                    String(
                      item?.name ??
                      item?.title ??
                      "Artikel"
                    ).trim(),
                  quantity:
                    Math.max(
                      1,
                      Number(
                        item?.quantity ??
                        1
                      ) || 1
                    ),
                })
              )
              .filter(
                (item: any) =>
                  item.name.length > 0
              )
          : [];

      const alertTotalAmount =
        String(
          payload?.current_total_price ??
          payload?.total_price ??
          "0"
        );

      const alertCurrencyCode =
        String(
          payload?.currency ??
          payload?.presentment_currency ??
          "CHF"
        ).toUpperCase();

      const alertResult =
        await createOrderAlert({
          shopifyOrderId:
            orderId,

          shopifyOrderName:
            orderName ??
            String(orderId),

          totalAmount:
            alertTotalAmount,

          currencyCode:
            alertCurrencyCode,

          fulfillmentType:
            "ORDER",

          items:
            alertItems,
        });

      console.log(
        alertResult.created
          ? "ALO Order Alert erstellt:"
          : "ALO Order Alert bereits vorhanden:",
        {
          orderId,
          orderName,
          alertId:
            alertResult.alert.id,
          total:
            alertTotalAmount,
          currency:
            alertCurrencyCode,
          items:
            alertItems.length,
        }
      );


      // ------------------------------------------------------
      // DUPLIKAT
      // ------------------------------------------------------

      if (!stored.created) {
        console.log(
          "Shopify Webhook bereits bekannt:",
          {
            webhookId,
            orderId,
            status:
              stored.event.status,
          }
        );

        return res
          .status(200)
          .json({
            ok: true,
            received: true,
            duplicate: true,
          });
      }


      console.log(
        "Shopify Webhook dauerhaft gespeichert:",
        {
          eventId:
            stored.event.id,

          webhookId,

          orderId,

          orderName,
        }
      );


      // ------------------------------------------------------
      // JETZT DARF SHOPIFY 200 BEKOMMEN
      //
      // Der Event existiert bereits dauerhaft in PostgreSQL.
      // ------------------------------------------------------

      res
        .status(200)
        .json({
          ok: true,
          received: true,
          persisted: true,
        });


      // ------------------------------------------------------
      // PIPELINE
      // ------------------------------------------------------

      void processStoredWebhook(
        stored.event.id,
        orderId
      );

      return;

    } catch (error: any) {
      console.error(
        "Shopify Webhook Error:",
        error?.message ??
          error
      );

      if (
        !res.headersSent
      ) {
        return res
          .status(500)
          .json({
            ok: false,
            error:
              "Webhook processing failed",
          });
      }

      return;
    }
  }
);



// ============================================================
// PRODUCTS / CREATE + UPDATE
// ============================================================

const PRODUCT_WEBHOOK_TOPICS =
  new Set([
    "products/create",
    "products/update",
  ]);

async function processStoredProductWebhook(
  eventId: string,
  payload: any
) {
  try {
    await markWebhookProcessing(
      eventId
    );

    const result =
      await processShopifyProductWebhook(
        payload
      );

    await markWebhookCompleted(
      eventId
    );

    console.log(
      "Shopify Product Webhook vollständig verarbeitet:",
      {
        eventId,
        action:
          result.action,
        productMasterId:
          "productMasterId" in result
            ? result.productMasterId
            : null,
        shopifyProductId:
          result.shopifyProductId,
      }
    );
  } catch (error: any) {
    const message =
      error?.message ??
      String(error);

    await markWebhookFailed(
      eventId,
      message
    );

    console.error(
      "Shopify Product Webhook Verarbeitung fehlgeschlagen:",
      {
        eventId,
        error: message,
      }
    );
  }
}

router.post(
  "/webhooks/shopify/products",
  async (req, res) => {
    try {
      const rawBody =
        req.body as Buffer;

      if (!Buffer.isBuffer(rawBody)) {
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "Webhook Raw Body fehlt.",
          });
      }

      const hmac =
        req.get(
          "X-Shopify-Hmac-Sha256"
        );

      if (
        !verifyShopifyWebhook(
          rawBody,
          hmac
        )
      ) {
        return res
          .status(401)
          .json({
            ok: false,
            error:
              "Invalid Shopify HMAC",
          });
      }

      const topic =
        req.get(
          "X-Shopify-Topic"
        );

      const shop =
        req.get(
          "X-Shopify-Shop-Domain"
        );

      const webhookId =
        req.get(
          "X-Shopify-Webhook-Id"
        );

      if (
        !topic ||
        !PRODUCT_WEBHOOK_TOPICS.has(
          topic
        )
      ) {
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "Unexpected webhook topic",
          });
      }

      if (!webhookId) {
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "Webhook ID fehlt.",
          });
      }

      let payload: any;

      try {
        payload =
          JSON.parse(
            rawBody.toString(
              "utf8"
            )
          );
      } catch {
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "Invalid JSON payload",
          });
      }

      const rawProductId =
        payload
          ?.admin_graphql_api_id ??
        payload?.id;

      if (!rawProductId) {
        return res
          .status(400)
          .json({
            ok: false,
            error:
              "Product ID fehlt.",
          });
      }

      const resourceId =
        String(rawProductId);

      const stored =
        await createWebhookEvent({
          webhookId,
          topic,
          shopDomain:
            shop ?? null,
          resourceId,
        });

      if (!stored.created) {
        return res
          .status(200)
          .json({
            ok: true,
            received: true,
            duplicate: true,
          });
      }

      console.log(
        "Shopify Product Webhook dauerhaft gespeichert:",
        {
          eventId:
            stored.event.id,
          webhookId,
          topic,
          resourceId,
        }
      );

      res
        .status(200)
        .json({
          ok: true,
          received: true,
          persisted: true,
        });

      void processStoredProductWebhook(
        stored.event.id,
        payload
      );

      return;
    } catch (error: any) {
      console.error(
        "Shopify Product Webhook Error:",
        error?.message ??
          error
      );

      if (!res.headersSent) {
        return res
          .status(500)
          .json({
            ok: false,
            error:
              "Product webhook processing failed",
          });
      }

      return;
    }
  }
);


export const shopifyWebhookRouter =
  router;
