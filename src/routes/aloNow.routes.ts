import {
  readAloNowPaymentEvidenceV4815
} from "../modules/aloNow/aloNowPaymentEvidence.v4815.js";


import {
  isNeutralAgePilotEvidenceV4631
} from "../modules/aloNow/aloNowNeutralAgePilot.v4631.js";

import {
  getAloNowDelivery as getNeutralPilotDeliveryV4648
} from "../database/aloNowDeliveries.js";

import aloNowGpsRouter from "./aloNowGps.routes.js";
import {
  db as paymentDbV4144
} from "../database/db.js";

import {
  getShopifyOrderById as getPaymentOrderV4144
} from "../integrations/shopify/orders.js";

import {
  toAloNowOfferPreviewV4129
} from "../modules/aloNow/aloNowDriverView.service.js";

import { db as aloNowCheckoutPoolV3062 } from "../database/db.js";
import { getShopifyAccessToken as getCheckoutShopifyTokenV3062 } from "../integrations/shopify/auth.js";
import { env as aloNowCheckoutEnvV3062 } from "../config/env.js";
import { createAloNowLiveCheckoutV3060D } from "../modules/aloNow/aloNowLiveCheckoutOrchestrator.v3060d.js";
import { getVerifiedAloNowQuote } from "../modules/aloNow/aloNowVerifiedRouting.service.js";
import {
  Router,
} from "express";

import {
  getStaffUser,
  requireStaffAuth,
} from "../middleware/staffAuth.js";

import {
  getAloDriverProfile,
  setAloDriverAvailability,
} from "../database/aloNowDrivers.js";
import {
  listActiveAloNowDeliveriesForDriver,
  listAvailableAloNowDeliveriesForDriver,
  setAloNowDriverDeliveryStatus,
  verifyAloNowAgeAtHandoff,
} from "../database/aloNowDeliveries.js";

import {
  claimAloNowDeliveryForDriver,
} from "../modules/aloNow/aloNowDelivery.service.js";
import {
  completeAloNowDeliveryForDriver,
} from "../modules/aloNow/aloNowCompletion.service.js";
import {
  toAloNowAssignedDeliveryView,
  toAloNowAvailableDeliveryView,
} from "../modules/aloNow/aloNowDriverView.service.js";


import {
  getAloNowAvailability,
} from "../modules/aloNow/aloNowAvailability.service.js";

// ALO_V4804_OFFER_DATA_CACHE
type AloOfferDataV4804 = {
  total_price: string | null;
  currency: string | null;
  roadDistanceKm: number | null;
  roadDurationSeconds: number | null;
  estimatedCommissionRappen: number | null;
};

const aloOfferCacheV4804 = new Map<
  string,
  {
    expires: number;
    promise: Promise<AloOfferDataV4804>;
  }
>();

async function readOfferDataV4804(
  orderId: string,
  workspace: string
): Promise<AloOfferDataV4804> {

  const empty: AloOfferDataV4804 = {
    total_price: null,
    currency: null,
    roadDistanceKm: null,
    roadDurationSeconds: null,
    estimatedCommissionRappen: null
  };

  if (
    !/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/.test(orderId) ||
    (workspace !== "AARAU" && workspace !== "OLTEN")
  ) return empty;

  const key = workspace + ":" + orderId;
  const now = Date.now();

  for (const [id, entry] of aloOfferCacheV4804) {
    if (entry.expires <= now) {
      aloOfferCacheV4804.delete(id);
    }
  }

  const cached = aloOfferCacheV4804.get(key);

  if (cached && cached.expires > now) {
    return cached.promise;
  }

  if (aloOfferCacheV4804.size >= 256) {
    return empty;
  }

  const promise = (async (): Promise<AloOfferDataV4804> => {

    const result = {...empty};

    try {
      const {getShopifyOrderById} =
        await import("../integrations/shopify/orders.js");

      const order = await getShopifyOrderById(orderId);

      if (
        !order ||
        String(order.id) !== orderId ||
        order.displayFinancialStatus !== "PAID" ||
        order.cancelledAt
      ) return result;

      const money =
        order.currentTotalPriceSet?.shopMoney ??
        order.totalPriceSet?.shopMoney;

      const amount = String(money?.amount ?? "");

      if (
        money?.currencyCode === "CHF" &&
        /^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$/.test(amount)
      ) {
        result.total_price = amount;
        result.currency = "CHF";
      }

      const address = order.shippingAddress;

      if (
        !address?.address1 ||
        !address?.zip ||
        !address?.city
      ) return result;

      const fullAddress = [
        address.address1,
        address.address2,
        `${address.zip} ${address.city}`,
        address.country ?? "Schweiz"
      ].filter(Boolean).join(", ");

      const road = await getVerifiedAloNowQuote(
        fullAddress,
        workspace
      );

      if (
        road.status !== "STANDARD" &&
        road.status !== "MANUAL_APPROVAL"
      ) return result;

      if (
        typeof road.roadDistanceKm === "number" &&
        Number.isFinite(road.roadDistanceKm) &&
        road.roadDistanceKm >= 0
      ) {
        result.roadDistanceKm = road.roadDistanceKm;
      }

      if (
        typeof road.roadDurationSeconds === "number" &&
        Number.isFinite(road.roadDurationSeconds) &&
        road.roadDurationSeconds >= 0
      ) {
        result.roadDurationSeconds =
          road.roadDurationSeconds;
      }

      // Informational tariff calculation only.
      // Does not create a commission booking or entitlement.
      if (
        road.status === "STANDARD" &&
        result.roadDistanceKm !== null &&
        result.roadDistanceKm > 0
      ) {
        const {quoteDriverCommissionV1861} =
          await import(
            "../modules/aloNow/aloNowDriverTariff.v1861.js"
          );

        const quote = quoteDriverCommissionV1861(
          Math.round(result.roadDistanceKm * 1000)
        );

        result.estimatedCommissionRappen =
          quote.quotedCommissionRappen;
      }

    } catch {
      // Keep unavailable fields null.
    }

    return result;
  })();

  const entry = {
    expires: now + 60000,
    promise
  };

  aloOfferCacheV4804.set(key, entry);

  void promise.then(data => {
    if (aloOfferCacheV4804.get(key) !== entry) return;

    entry.expires = Date.now() + (
      data.total_price !== null &&
      data.roadDistanceKm !== null &&
      data.roadDurationSeconds !== null
        ? 60000
        : 15000
    );
  });

  return promise;
}



const aloNowRouter =
  Router();

aloNowRouter.get(
  "/availability",
  async (req, res) => {
    try {
      const workspace =
        String(req.query.workspace ?? "AARAU")
          .trim()
          .toUpperCase();

      if (
        workspace !== "AARAU" &&
        workspace !== "OLTEN"
      ) {
        return res.status(400).json({
          ok: false,
          error: "INVALID_ALO_NOW_WORKSPACE",
          allowedWorkspaces: [
            "AARAU",
            "OLTEN",
          ],
        });
      }

      const requiresAgeCheckRaw =
        String(
          req.query.requiresAgeCheck ?? "false"
        )
          .trim()
          .toLowerCase();

      if (
        requiresAgeCheckRaw !== "true" &&
        requiresAgeCheckRaw !== "false"
      ) {
        return res.status(400).json({
          ok: false,
          error:
            "INVALID_REQUIRES_AGE_CHECK",
        });
      }

      const requiresAgeCheck =
        requiresAgeCheckRaw === "true";

      const availability =
        await getAloNowAvailability(
          workspace,
          requiresAgeCheck
        );

      return res.json({
        ok: true,
        ...availability,
      });
    } catch (error) {
      console.error(
        "ALO NOW AVAILABILITY ERROR",
        error
      );

      return res.status(500).json({
        ok: false,
        error: "ALO_NOW_AVAILABILITY_FAILED",
      });
    }
  }
);

aloNowRouter.get(
  "/driver/profile",
  requireStaffAuth,
  async (req, res) => {
    try {
      const staffUser =
        getStaffUser(res);

      const profile =
        await getAloDriverProfile(
          staffUser.id
        );

      if (!profile) {
        return res.status(404).json({
          ok: false,
          error:
            "ALO_DRIVER_PROFILE_NOT_FOUND",
        });
      }

      return res.json({
        ok: true,
        driver: {
          staffUserId:
            profile.staff_user_id,
          approved:
            profile.approved,
          availabilityStatus:
            profile.availability_status,
          workspace:
            profile.home_workspace,
          transportType:
            profile.transport_type,
          approvedForAgeRestricted:
            profile.approved_for_age_restricted,
          maxActiveDeliveries:
            profile.max_active_deliveries,
          onlineSince:
            profile.online_since,
          lastSeenAt:
            profile.last_seen_at,
        },
      });
    } catch (error) {
      console.error(
        "ALO NOW DRIVER PROFILE ERROR",
        error
      );

      return res.status(500).json({
        ok: false,
        error:
          "ALO_DRIVER_PROFILE_FAILED",
      });
    }
  }
);

aloNowRouter.patch(
  "/driver/availability",
  requireStaffAuth,
  async (req, res) => {
    try {
      const staffUser =
        getStaffUser(res);

      const status =
        String(
          req.body?.status ?? ""
        )
          .trim()
          .toUpperCase();

      if (
        status !== "ONLINE" &&
        status !== "OFFLINE"
      ) {
        return res.status(400).json({
          ok: false,
          error:
            "INVALID_DRIVER_AVAILABILITY",
          allowedStatuses: [
            "ONLINE",
            "OFFLINE",
          ],
        });
      }

      const result =
        await setAloDriverAvailability(
          staffUser.id,
          status
        );

      if (!result.ok) {
        const httpStatus =
          result.reason ===
          "DRIVER_NOT_FOUND"
            ? 404
            : 409;

        return res.status(
          httpStatus
        ).json({
          ok: false,
          error:
            result.reason,
          driver:
            result.profile,
        });
      }

      return res.json({
        ok: true,
        driver: {
          staffUserId:
            result.profile.staff_user_id,
          approved:
            result.profile.approved,
          availabilityStatus:
            result.profile.availability_status,
          workspace:
            result.profile.home_workspace,
          transportType:
            result.profile.transport_type,
          approvedForAgeRestricted:
            result.profile.approved_for_age_restricted,
          maxActiveDeliveries:
            result.profile.max_active_deliveries,
          onlineSince:
            result.profile.online_since,
          lastSeenAt:
            result.profile.last_seen_at,
        },
      });
    } catch (error) {
      console.error(
        "ALO NOW DRIVER AVAILABILITY ERROR",
        error
      );

      return res.status(500).json({
        ok: false,
        error:
          "ALO_DRIVER_AVAILABILITY_FAILED",
      });
    }
  }
);

aloNowRouter.get(
  "/deliveries/available",
  requireStaffAuth,
  async (req, res) => {
    try {
      const staffUser =
        getStaffUser(res);

      const deliveries =
        await listAvailableAloNowDeliveriesForDriver(
          staffUser.id
        );

      // ALO_NOW_V4129_OFFER_DETAILS
      // ALO_V4808E_PRODUCTION_OFFER_ENRICHMENT
      const candidates = await Promise.all(
        deliveries.map(async delivery => {
          const preview =
            await toAloNowOfferPreviewV4129(delivery);

          const data = await readOfferDataV4804(
            String(delivery.shopify_order_id),
            String(delivery.fulfillment_workspace)
          );

          return {
            ...preview,
            ...data
          };
        })
      );

      // Check eligibility again after the Shopify fetch.
      const stillAvailable =
        await listAvailableAloNowDeliveriesForDriver(
          staffUser.id
        );

      const availableIds = new Set(
        stillAvailable.map(d => d.shopify_order_id)
      );

      const deliveryViews = candidates.filter(
        d => availableIds.has(d.orderId)
      );

      return res.json({
        ok: true,
        deliveries: deliveryViews,
        count: deliveryViews.length,
      });
    } catch (error) {
      console.error(
        "ALO NOW AVAILABLE DELIVERIES ERROR",
        error
      );

      return res.status(500).json({
        ok: false,
        error:
          "ALO_NOW_AVAILABLE_DELIVERIES_FAILED",
      });
    }
  }
);

aloNowRouter.get(
  "/deliveries/mine",
  requireStaffAuth,
  async (req, res) => {
    try {
      const staffUser =
        getStaffUser(res);

      const deliveries =
        await listActiveAloNowDeliveriesForDriver(
          staffUser.id
        );

      const deliveryViews =
        await Promise.all(
          deliveries.map((delivery) =>
            toAloNowAssignedDeliveryView(
              delivery,
              staffUser.id
            )
          )
        );

      return res.json({
        ok: true,
        deliveries: deliveryViews,
        count: deliveryViews.length,
      });
    } catch (error) {
      console.error(
        "ALO NOW MY DELIVERIES ERROR",
        error
      );

      return res.status(500).json({
        ok: false,
        error:
          "ALO_NOW_MY_DELIVERIES_FAILED",
      });
    }
  }
);

aloNowRouter.post(
  "/deliveries/:orderId/claim",
  requireStaffAuth,
  async (req, res) => {
    try {
      const staffUser =
        getStaffUser(res);

      const orderId =
        String(
          req.params.orderId ?? ""
        ).trim();

      if (!orderId) {
        return res.status(400).json({
          ok: false,
          error:
            "SHOPIFY_ORDER_ID_REQUIRED",
        });
      }

      const result =
        await claimAloNowDeliveryForDriver(
          orderId,
          staffUser.id
        );

      if (!result.ok) {
        const httpStatus =
          result.reason ===
          "NOT_AVAILABLE"
            ? 404
            : 409;

        return res.status(
          httpStatus
        ).json({
          ok: false,
          error:
            result.reason,
          delivery:
            result.delivery,
        });
      }

      return res.json({
        ok: true,
        delivery:
          result.delivery,
        alreadyAssignedToMe:
          result.alreadyAssignedToMe,
        automaticallyReadyForPickup:
          "automaticallyReadyForPickup"
            in result
            ? result.automaticallyReadyForPickup
            : false,
      });
    } catch (error) {
      console.error(
        "ALO NOW DELIVERY CLAIM ERROR",
        error
      );

      return res.status(500).json({
        ok: false,
        error:
          "ALO_NOW_DELIVERY_CLAIM_FAILED",
      });
    }
  }
);



// ALO_NOW_V4144_RESTORE_VERIFIED_PAYMENT_PREVIEW

aloNowRouter.get(
  "/deliveries/:orderId/payment-preview",
  requireStaffAuth,
  async (req,res)=>{
    try{

      const user=getStaffUser(res);

      const raw=String(
        req.params.orderId??""
      ).trim();

      const numeric=raw.replace(
        /^gid:\/\/shopify\/Order\//,
        ""
      );

      if(!/^[1-9][0-9]*$/.test(numeric)){
        return res.status(400).json({
          ok:false,
          error:"INVALID_SHOPIFY_ORDER_ID"
        });
      }

      const gid=`gid://shopify/Order/${numeric}`;

      const result=await paymentDbV4144.query(`
        SELECT
          d.shopify_order_id,
          d.shopify_order_name,
          d.fulfillment_workspace,
          d.assigned_driver_user_id::text AS driver_id
        FROM public.alo_now_deliveries d
        WHERE d.shopify_order_id IN ($1,$2)
      `,[numeric,gid]);

      if(result.rowCount!==1){
        return res.status(404).json({
          ok:false,
          error:"ALO_NOW_DELIVERY_NOT_FOUND"
        });
      }

      const delivery=result.rows[0];

      if(delivery.driver_id!==String(user.id)){
        return res.status(403).json({
          ok:false,
          error:"ALO_NOW_PAYMENT_ACCESS_DENIED"
        });
      }

      // ALO_V4815_SHARED_PAYMENT_EVIDENCE
      const evidence=
        await readAloNowPaymentEvidenceV4815(gid);

      if(!evidence.found){
        return res.status(404).json({
          ok:false,
          error:"SHOPIFY_ORDER_NOT_FOUND"
        });
      }

      const verified=evidence.verified;

      return res.json({
        ok:true,
        orderId:raw,
        orderName:delivery.shopify_order_name,
        workspace:delivery.fulfillment_workspace,
        currency:"CHF",
        dueRappen:0,
        shopifyFinancialStatus:
          evidence.shopifyFinancialStatus,

        paymentMethod:"UNVERIFIED",

        verifiedPaymentMethod:
          verified?"ONLINE":"UNVERIFIED",

        paymentEvidence:
          verified
            ?"ONLINE_PAYMENT_VERIFIED"
            :"NOT_VERIFIED",

        cashCollectionAllowed:false,
        canConfirmPayment:false,

        message:verified
          ?"Online-Zahlung bestätigt"
          :"Zahlung konnte nicht vollständig bestätigt werden"
      });

    }catch(error){

      console.error(
        "ALO_NOW_V4144_PAYMENT_PREVIEW_FAILED",
        error
      );

      return res.status(500).json({
        ok:false,
        error:"ALO_NOW_PAYMENT_PREVIEW_FAILED"
      });

    }
  }
);


aloNowRouter.post(
  "/deliveries/:orderId/pickup",
  requireStaffAuth,
  async (req, res) => {
    try {
      const staffUser =
        getStaffUser(res);

      const orderId =
        String(
          req.params.orderId ?? ""
        ).trim();

      if (!orderId) {
        return res.status(400).json({
          ok: false,
          error:
            "SHOPIFY_ORDER_ID_REQUIRED",
        });
      }

      const result =
        await setAloNowDriverDeliveryStatus(
          orderId,
          staffUser.id,
          "PICKED_UP"
        );

      if (!result.ok) {
        const httpStatus =
          result.reason === "NOT_FOUND"
            ? 404
            : 409;

        return res.status(
          httpStatus
        ).json({
          ok: false,
          error:
            result.reason,
          delivery:
            result.delivery,
        });
      }

      return res.json({
        ok: true,
        delivery:
          result.delivery,
        alreadyApplied:
          result.alreadyApplied,
      });
    } catch (error) {
      console.error(
        "ALO NOW DELIVERY PICKUP ERROR",
        error
      );

      return res.status(500).json({
        ok: false,
        error:
          "ALO_NOW_DELIVERY_PICKUP_FAILED",
      });
    }
  }
);



aloNowRouter.post(
  "/deliveries/:orderId/start",
  requireStaffAuth,
  async (req, res) => {
    try {
      const staffUser =
        getStaffUser(res);

      const orderId =
        String(
          req.params.orderId ?? ""
        ).trim();

      if (!orderId) {
        return res.status(400).json({
          ok: false,
          error:
            "SHOPIFY_ORDER_ID_REQUIRED",
        });
      }

      const result =
        await setAloNowDriverDeliveryStatus(
          orderId,
          staffUser.id,
          "ON_THE_WAY"
        );

      if (!result.ok) {
        const httpStatus =
          result.reason === "NOT_FOUND"
            ? 404
            : 409;

        return res.status(
          httpStatus
        ).json({
          ok: false,
          error:
            result.reason,
          delivery:
            result.delivery,
        });
      }

      return res.json({
        ok: true,
        delivery:
          result.delivery,
        alreadyApplied:
          result.alreadyApplied,
      });
    } catch (error) {
      console.error(
        "ALO NOW DELIVERY START ERROR",
        error
      );

      return res.status(500).json({
        ok: false,
        error:
          "ALO_NOW_DELIVERY_START_FAILED",
      });
    }
  }
);



// ALO_V4631_NEUTRAL_AGE_PILOT
// A single non-regulated synthetic Shopify TEST order. Default OFF.
// No public product publishing, payment simulation or commercial authorization.
async function readNeutralAgePilotV4631(orderId:string, staffUserId:string) {
  const allowedOrder=process.env.ALO_NOW_AGE_PILOT_ORDER_ID;
  const allowedProduct=process.env.ALO_NOW_AGE_PILOT_PRODUCT_ID;
  if (
    process.env.ALO_NOW_AGE_TEST_PILOT_ENABLED !== "true" ||
    !/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/.test(orderId) ||
    allowedOrder !== orderId ||
    !allowedProduct ||
    !/^gid:\/\/shopify\/Product\/[1-9][0-9]*$/.test(allowedProduct)
  ) throw new Error("AGE_PILOT_NOT_ENABLED");

  const delivery=await getNeutralPilotDeliveryV4648(orderId);
  const profile=await getAloDriverProfile(staffUserId);
  if (
    !delivery || String(delivery.assigned_driver_user_id)!==String(staffUserId) ||
    profile?.approved!==true || profile.approved_for_age_restricted!==true ||
    delivery.fulfillment_workspace!=="AARAU" ||
    delivery.requires_age_check!==true || delivery.age_requirement!=="AGE_18" ||
    !["READY_FOR_PICKUP","PICKED_UP","ON_THE_WAY","DELIVERED"].includes(delivery.delivery_status)
  ) throw new Error("AGE_PILOT_DELIVERY_NOT_ELIGIBLE");

  const shop=aloNowCheckoutEnvV3062.shopify.shop
    .replace(/^https?:\/\//,"").replace(/\/$/,"");
  const domain=shop.endsWith(".myshopify.com")?shop:shop+".myshopify.com";
  if(!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(domain))
    throw new Error("AGE_PILOT_SHOP_DOMAIN_INVALID");
  const version=aloNowCheckoutEnvV3062.shopify.apiVersion;
  if(!/^\d{4}-\d{2}$/.test(version)) throw new Error("AGE_PILOT_VERSION_INVALID");
  const token=await getCheckoutShopifyTokenV3062();
  const response=await fetch(`https://${domain}/admin/api/${version}/graphql.json`,{
    method:"POST",
    headers:{"Content-Type":"application/json","X-Shopify-Access-Token":token},
    signal:AbortSignal.timeout(10000),
    body:JSON.stringify({
      query:`query AloAgePilot($id:ID!){
        order(id:$id){
          id test cancelledAt displayFinancialStatus
          lineItems(first:50){
            pageInfo{hasNextPage}
            edges{node{id quantity variant{product{
              id title ageRequirement:metafield(namespace:"alo",key:"age_requirement"){value}
            }}}}
          }
        }
      }`,
      variables:{id:orderId}
    })
  });
  if(!response.ok) throw new Error("AGE_PILOT_SHOPIFY_READ_FAILED");
  const payload:unknown=await response.json();
  if(!isNeutralAgePilotEvidenceV4631(payload,orderId,allowedProduct))
    throw new Error("AGE_PILOT_SHOPIFY_EVIDENCE_INVALID");

  return delivery;
}

aloNowRouter.get(
  "/deliveries/:orderId/age-pilot",
  requireStaffAuth,
  async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    try{
      const staff=getStaffUser(res);
      const orderId=String(req.params.orderId??"");
      const delivery=await readNeutralAgePilotV4631(orderId,staff.id);
      return res.json({ok:true,orderId,deliveryId:String(delivery.id),
        ageRequirement:"AGE_18",testOnly:true});
    }catch{
      return res.status(409).json({ok:false,error:"AGE_PILOT_NOT_ELIGIBLE"});
    }
  }
);

aloNowRouter.post(
  "/deliveries/:orderId/age-pilot/verify",
  requireStaffAuth,
  async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    try{
      const staff=getStaffUser(res);
      const orderId=String(req.params.orderId??"");
      const delivery=await readNeutralAgePilotV4631(orderId,staff.id);
      if(delivery.delivery_status!=="ON_THE_WAY" || req.body?.method!=="ID_CHECK")
        return res.status(409).json({ok:false,error:"AGE_PILOT_NOT_ON_THE_WAY"});
      const result=await verifyAloNowAgeAtHandoff(orderId,staff.id,{
        birthDate:typeof req.body?.birthDate==="string"?req.body.birthDate:"",
        originalDocumentChecked:req.body?.originalDocumentChecked===true,
        identityMatchesRecipient:req.body?.identityMatchesRecipient===true,
        documentValid:req.body?.documentValid===true
      });
      if(!result.ok) return res.status(409).json({ok:false,error:result.reason});
      return res.json({ok:true,delivery:result.delivery,alreadyVerified:result.alreadyVerified});
    }catch{
      return res.status(422).json({ok:false,error:"AGE_PILOT_VERIFICATION_REJECTED"});
    }
  }
);

aloNowRouter.post(
  "/deliveries/:orderId/age-pilot/complete",
  requireStaffAuth,
  async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    try{
      const staff=getStaffUser(res);
      const orderId=String(req.params.orderId??"");
      const delivery=await readNeutralAgePilotV4631(orderId,staff.id);
      if (
        !["ON_THE_WAY","DELIVERED"].includes(delivery.delivery_status) ||
        delivery.age_verification_status!=="VERIFIED_AT_HANDOFF" ||
        delivery.age_verification_method!=="ID_CHECK" ||
        delivery.age_verified_at==null ||
        String(delivery.age_verified_by_driver_user_id)!==String(staff.id)
      ) return res.status(409).json({ok:false,error:"AGE_PILOT_VERIFICATION_REQUIRED"});
      const result=await completeAloNowDeliveryForDriver(orderId,staff.id);
      return res.json({
        ok:true,delivery:result.delivery,alreadyDelivered:result.alreadyDelivered,
        shopifyFulfillmentStatus:result.shopifyFulfillmentStatus,
        workflow:{pack_status:result.workflow.pack_status}
      });
    }catch{
      return res.status(409).json({ok:false,error:"AGE_PILOT_COMPLETION_NOT_CONFIRMED"});
    }
  }
);


aloNowRouter.post(
  "/deliveries/:orderId/verify-age",
  requireStaffAuth,
  async (req, res) => {
    try {
      const staffUser =
        getStaffUser(res);

      const orderId =
        String(
          req.params.orderId ?? ""
        ).trim();

      if (!orderId) {
        return res.status(400).json({
          ok: false,
          error:
            "SHOPIFY_ORDER_ID_REQUIRED",
        });
      }

      const profile = await getAloDriverProfile(staffUser.id);

      if (
        profile?.approved !== true ||
        profile.approved_for_age_restricted !== true
      ) {
        return res.status(403).json({
          ok:false,
          error:"AGE_DRIVER_NOT_APPROVED"
        });
      }

      if (req.body?.method !== "ID_CHECK") {
        return res.status(400).json({
          ok:false,
          error:"ALO_NOW_HANDOFF_ID_CHECK_ONLY"
        });
      }

      const result =
        await verifyAloNowAgeAtHandoff(
          orderId,
          staffUser.id,
          {
            birthDate:
              typeof req.body?.birthDate === "string"
                ? req.body.birthDate : "",
            originalDocumentChecked:
              req.body?.originalDocumentChecked === true,
            identityMatchesRecipient:
              req.body?.identityMatchesRecipient === true,
            documentValid:
              req.body?.documentValid === true
          }
        );

      if (!result.ok) {
        const status =
          result.reason === "NOT_FOUND"
            ? 404
            : result.reason ===
                "NOT_ASSIGNED_TO_DRIVER"
              ? 403
              : 409;

        return res.status(status).json({
          ok: false,
          error: result.reason,
          delivery: result.delivery,
        });
      }

      return res.json({
        ok: true,
        delivery: result.delivery,
        alreadyVerified:
          result.alreadyVerified,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "AGE_EVIDENCE_REJECTED"
      ) {
        return res.status(422).json({
          ok:false,
          error:"AGE_EVIDENCE_REJECTED"
        });
      }

      console.error("ALO NOW AGE VERIFY FAILED");

      return res.status(500).json({
        ok: false,
        error:
          "ALO_NOW_AGE_VERIFY_FAILED",
      });
    }
  }
);


// ALO_NOW_V4309_DRIVER_EARNINGS
// Read-only, authenticated, owner-scoped.

aloNowRouter.get(
  "/deliveries/:orderId/earnings-summary",
  requireStaffAuth,
  async (req,res)=>{

    res.setHeader("Cache-Control","no-store");

    try{

      const staffUser=getStaffUser(res);

      const driverId=String(staffUser.id);

      const orderId=String(
        req.params.orderId??""
      ).trim();

      if(
        !/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/.test(orderId)
      ){

        return res.status(400).json({
          ok:false,
          error:"INVALID_ORDER_ID"
        });

      }

      const {db}=await import(
        "../database/db.js"
      );

      const owned=await db.query(`
        SELECT fulfillment_workspace
        FROM alo_now_deliveries
        WHERE shopify_order_id=$1
          AND assigned_driver_user_id::text=$2
      `,[orderId,driverId]);

      if(owned.rows.length!==1){

        return res.status(404).json({
          ok:false,
          error:"DELIVERY_NOT_FOUND"
        });

      }

      const {readDeliveryEarningsV4304}=
        await import(
          "../modules/aloNow/aloNowDeliveryEarnings.v4304.js"
        );

      const earnings=
        await readDeliveryEarningsV4304(
          orderId,
          driverId,
          owned.rows[0].fulfillment_workspace
        );

      return res.json({
        ok:true,
        ...earnings
      });

    }catch(error){

      console.error(
        "ALO NOW V4309 EARNINGS ERROR",
        error
      );

      return res.status(500).json({
        ok:false,
        error:"EARNINGS_SUMMARY_UNAVAILABLE"
      });

    }

  }
);

aloNowRouter.post(
  "/deliveries/:orderId/deliver",
  requireStaffAuth,
  async (req, res) => {
    try {
      const staffUser =
        getStaffUser(res);

      const orderId =
        String(
          req.params.orderId ?? ""
        ).trim();

      if (!orderId) {
        return res.status(400).json({
          ok: false,
          error:
            "SHOPIFY_ORDER_ID_REQUIRED",
        });
      }

      const result =
        await completeAloNowDeliveryForDriver(
          orderId,
          staffUser.id
        );

      // ALO_NOW_V4331_AUTO_COMMISSION
      // Finance failure must not undo delivery.

      let commissionBookingV4331={
        status:"PENDING",
        commissionRappen:null as number|null
      };

      if(
        process.env.ALO_NOW_AUTO_COMMISSION_ENABLED
          ==="true"
      ){

        try{

          const {db}=await import(
            "../database/db.js"
          );

          const owned=await db.query(`
            SELECT fulfillment_workspace
            FROM alo_now_deliveries
            WHERE shopify_order_id=$1
              AND assigned_driver_user_id::text=$2
              AND delivery_status='DELIVERED'
              AND delivered_at IS NOT NULL
              AND cancelled_at IS NULL
          `,[
            orderId,
            String(staffUser.id)
          ]);

          if(owned.rows.length!==1){

            throw new Error(
              "COMMISSION_DELIVERY_SCOPE_REQUIRED"
            );

          }

          const workspace=
            owned.rows[0].fulfillment_workspace;

          if(
            workspace!=="AARAU" &&
            workspace!=="OLTEN"
          ){

            throw new Error(
              "INVALID_COMMISSION_WORKSPACE"
            );

          }

          const {
            verifyCommissionEvidenceV4325
          }=await import(
            "../modules/aloNow/aloNowCommissionEvidence.v4325.js"
          );

          const evidence=
            await verifyCommissionEvidenceV4325(
              orderId
            );

          if(evidence.verified){

            const {
              bookOnlineCommissionV4318
            }=await import(
              "../modules/aloNow/aloNowOnlineCommission.v4318.js"
            );

            const booked=
              await bookOnlineCommissionV4318({

                orderId,

                driverUserId:String(
                  staffUser.id
                ),

                workspace,

                providerPaymentVerified:true,

                refundsChecked:true,

                finalHandoffVerified:true,

                paymentReference:
                  "SHOPIFY-ORDER:"+orderId

              });

            commissionBookingV4331={
              status:booked.alreadyBooked
                ?"ALREADY_BOOKED"
                :"BOOKED",

              commissionRappen:
                booked.commissionRappen

            };

          }else{

            commissionBookingV4331={
              status:evidence.fullyDiscounted
                ?"DISCOUNT_REVIEW"
                :"PAYMENT_REVIEW",

              commissionRappen:null
            };

          }

        }catch(error){

          commissionBookingV4331={
            status:"FINANCE_REVIEW_REQUIRED",
            commissionRappen:null
          };

          console.error(
            "ALO NOW V4331 COMMISSION PENDING",
            orderId,
            error instanceof Error
              ?error.message
              :"UNKNOWN_ERROR"
          );

        }

      }else{

        commissionBookingV4331={
          status:"AUTO_BOOKING_DISABLED",
          commissionRappen:null
        };

      }



      return res.json({
        ok: true,
        delivery:
          result.delivery,
        alreadyDelivered:
          result.alreadyDelivered,
        shopifyFulfillmentStatus:
          result.shopifyFulfillmentStatus,
        commissionBooking:
          commissionBookingV4331,
        workflow:
          result.workflow,

      });
    } catch (error) {
      console.error(
        "ALO NOW DELIVERY DELIVER ERROR",
        error
      );

      return res.status(500).json({
        ok: false,
        error:
          "ALO_NOW_DELIVERY_DELIVER_FAILED",
      });
    }
  }
);


aloNowRouter.post("/order-requests", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  // ALO_NOW_V2948W_PUBLIC_INTAKE_KILL_SWITCH
  // Independent from existing staff and offer workflows.
  if (process.env.ALO_NOW_PUBLIC_INTAKE_ENABLED !== "true") {
    return res.status(503).json({
      ok: false,
      error: "ALO_NOW_PUBLIC_INTAKE_DISABLED"
    });
  }
  if (process.env.ALO_NOW_REQUESTS_ENABLED !== "true") {
    return res.status(503).json({ ok: false, error: "ALO_NOW_REQUESTS_NOT_ENABLED" });
  }
  const { randomUUID, randomBytes, createHash } = await import("node:crypto");
  // ALO_NOW_CUSTOMER_STATUS_V5: independent random customer token, never log it.
  const customerStatusToken = randomBytes(32).toString("base64url");
  const customerStatusTokenHash = createHash("sha256").update(customerStatusToken).digest("hex");
  const { db } = await import("../database/db.js");
  const body = req.body ?? {};
  const workspace = typeof body.workspace === "string" ? body.workspace.trim().toUpperCase() : "";
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const clientRequestId = typeof body.clientRequestId === "string" ? body.clientRequestId.trim() : "";
  const items = body.items;

  // V3658_NEW_CONTACT
  const {validateAloNowDeliveryContact,
    formatAloNowDeliveryAddress} =
    await import("../modules/aloNow/aloNowDeliveryContact.js");

  let validatedContactV3658:
    ReturnType<typeof validateAloNowDeliveryContact> | null = null;

  if (body.deliveryContact !== undefined) {
    try {
      validatedContactV3658 =
        validateAloNowDeliveryContact(body.deliveryContact);
      if (formatAloNowDeliveryAddress(validatedContactV3658)
          !== address) {
        return res.status(422).json({
          ok:false,error:"DELIVERY_ADDRESS_MISMATCH"
        });
      }
    } catch {
      return res.status(422).json({
        ok:false,error:"INVALID_DELIVERY_CONTACT"
      });
    }
  }
  if (!(["AARAU", "OLTEN"].includes(workspace)) || address.length < 8 || address.length > 180 ||
      !/^[A-Za-z0-9_-]{16,100}$/.test(clientRequestId) ||
      !Array.isArray(items) || items.length < 1 || items.length > 15 ||
      !items.every((x: unknown) => {
        if (!x || typeof x !== "object") return false;
        const item = x as Record<string, unknown>;
        return typeof item.variantId === "string" &&
          /^gid:\/\/shopify\/ProductVariant\/[0-9]+$/.test(item.variantId) &&
          Number.isInteger(item.quantity) && Number(item.quantity) >= 1 && Number(item.quantity) <= 30 &&
          Object.keys(item).every(k => k === "variantId" || k === "quantity");
      })) {
    return res.status(400).json({ ok: false, error: "INVALID_ORDER_REQUEST" });
  }
  // A customer can request a review, not a final checkout or price commitment.
  // Until trusted Shopify variant price and age checks exist, admin cannot "accept".
  try {
    const quote = await getVerifiedAloNowQuote(address, workspace as "AARAU" | "OLTEN");
    if (!quote.ok || (quote.status !== "STANDARD" && quote.status !== "MANUAL_APPROVAL") ||
        typeof quote.roadDistanceKm !== "number" || !Number.isFinite(quote.roadDistanceKm)) {
      return res.status(422).json({ ok: false, error: "DELIVERY_ROUTE_UNVERIFIED" });
    }
    // ALO_NOW_SHOPIFY_CART_GUARD_V1: trust server-fetched price, not browser values.
    // AGE_16/18 and unreviewed products are blocked (pilot NONE only).
    const { verifyAloNowShopifyCart, AloNowCartError } =
      await import("../modules/aloNow/aloNowShopifyCartGuard.service.js");
    let verifiedCart;
    try {
      verifiedCart = await verifyAloNowShopifyCart(items);
    } catch (error) {
      if (error instanceof AloNowCartError) {
        return res.status(422).json({ ok: false, error: error.code });
      }
      console.error("ALO NOW SHOPIFY CART LOOKUP FAILED", error);
      return res.status(503).json({ ok: false, error: "SHOPIFY_VALIDATION_UNAVAILABLE" });
    }
    const result = await db.query<{id: string; status: string; created_at: Date}>(`
      INSERT INTO alo_now_order_requests
        (id, client_request_id, workspace, delivery_address, items,
         quote_status, road_distance_km, quoted_delivery_fee_chf, verified_subtotal_chf, verified_at, customer_status_token_hash, delivery_contact)
      VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,NOW(),$10,$11::jsonb)
      ON CONFLICT (client_request_id) DO NOTHING
      RETURNING id, status, created_at
    `, [randomUUID(), clientRequestId, workspace, address,
        JSON.stringify(verifiedCart.items), quote.status, quote.roadDistanceKm,
        quote.deliveryFeeCHF, verifiedCart.subtotalCHF,
        customerStatusTokenHash,
        validatedContactV3658
          ? JSON.stringify(validatedContactV3658)
          : null]);
    if (!result.rows[0]) {
      return res.status(409).json({ ok: false, error: "REQUEST_ID_ALREADY_USED" });
    }
    // V4020_ADMIN_REQUEST_PUSH
    try {
      const {sendAloNowAdminRequestPushV4020} =
        await import("../modules/aloNow/aloNowAdminRequestPush.v4020.js");

      const report = await sendAloNowAdminRequestPushV4020(
        result.rows[0].id,
        workspace,
        quote.status === "MANUAL_APPROVAL"
      );

      console.info("ALO_NOW_ADMIN_REQUEST_PUSH", report);
    } catch {
      console.error("ALO_NOW_ADMIN_REQUEST_PUSH_FAILED");
    }

    // V3905_STANDARD_DRIVER: send after committed, idempotent request creation.
    if (quote.status === "STANDARD") {
      try {
        const {sendAloNowDriverOfferPushV3562} = await import(
          "../modules/aloNow/aloNowDriverOfferPush.v3562.js"
        );
        const pushResult = await sendAloNowDriverOfferPushV3562(
          result.rows[0].id, workspace
        );
        console.info("ALO_NOW_STANDARD_PUSH", {
          recipients: pushResult.recipients,
          accepted: pushResult.accepted,
          errors: pushResult.errors
        });
      } catch {
        console.error("ALO_NOW_STANDARD_PUSH_FAILED");
      }
    }
    return res.status(202).json({ ok: true, requestId: result.rows[0].id,
      status: "PENDING_REVIEW", checkoutAllowed: false, customerStatusToken,
      verifiedSubtotalCHF: verifiedCart.subtotalCHF, currency: "CHF",
      message: "Unverbindliche Lieferanfrage gespeichert. Keine Bestellung oder Zahlung erfolgt." });
  } catch (error) {
    console.error("ALO NOW REQUEST INTAKE FAILED", error);
    return res.status(503).json({ ok: false, error: "ORDER_REQUEST_UNAVAILABLE" });
  }
});


// V3658_CUSTOMER_CONTACT_RECOVERY
aloNowRouter.post(
  "/order-requests/:id/delivery-contact",
  async (req,res) => {
    res.setHeader("Cache-Control","no-store");

    const requestId=String(req.params.id ?? "");
    const token=req.body?.statusToken;

    if (
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId) ||
      typeof token !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(token)
    ) {
      return res.status(400).json({
        ok:false,error:"INVALID_CONTACT_AUTHORIZATION"
      });
    }

    try {
      const {createHash}=await import("node:crypto");
      const {db}=await import("../database/db.js");
      const {
        validateAloNowDeliveryContact,
        formatAloNowDeliveryAddress
      }=await import("../modules/aloNow/aloNowDeliveryContact.js");

      let contact;
      try {
        contact=validateAloNowDeliveryContact(
          req.body?.deliveryContact
        );
      } catch {
        return res.status(422).json({
          ok:false,error:"INVALID_DELIVERY_CONTACT"
        });
      }

      const tokenHash=createHash("sha256")
        .update(token).digest("hex");

      const address=formatAloNowDeliveryAddress(contact);

      const result=await db.query(`
        UPDATE public.alo_now_order_requests r
        SET delivery_contact=$3::jsonb,
            updated_at=NOW()
        WHERE r.id=$1
          AND r.customer_status_token_hash=$2
          AND r.workspace='AARAU'
          AND r.delivery_address=$4
          AND r.delivery_contact IS NULL
          AND r.status IN ('PENDING_REVIEW','CONTACTED')
          AND NOT EXISTS (
            SELECT 1
            FROM public.alo_now_checkout_attempts a
            WHERE a.request_id=r.id
          )
          AND NOT EXISTS (
            SELECT 1
            FROM public.alo_now_payment_states p
            WHERE p.request_id=r.id
              AND p.phase NOT IN ('AWAITING_PAYMENT')
          )
        RETURNING r.id
      `,[requestId,tokenHash,JSON.stringify(contact),address]);

      if (result.rowCount !== 1) {
        return res.status(409).json({
          ok:false,error:"CONTACT_UPDATE_NOT_ALLOWED"
        });
      }

      return res.json({
        ok:true,contactSaved:true,checkoutAllowed:false
      });
    } catch (error) {
      console.error(
        "V3658 CONTACT RECOVERY FAILED",
        error instanceof Error ? error.name : "UNKNOWN"
      );
      return res.status(503).json({
        ok:false,error:"CONTACT_UPDATE_UNAVAILABLE"
      });
    }
  }
);


// ALO_NOW_V4816_OVERVIEW_ROUTE

aloNowRouter.get(
  "/operational-overview",
  requireStaffAuth,
  async (req,res)=>{
    res.setHeader("Cache-Control","no-store");

    try{
      const staff=getStaffUser(res);

      const role=String(
        staff.role??""
      ).toUpperCase();

      const allowedWorkspaces=(
        staff.allowedWorkspaces??[]
      ).filter(
        (w:string)=>w==="AARAU"||w==="OLTEN"
      );

      const {
        readOperationalOverviewV4816
      }=await import(
        "../modules/aloNow/aloNowOperationalOverview.v4816.js"
      );

      const requestedMode=
        String(req.query.mode??"ACTIVE");

      if(
        requestedMode!=="ACTIVE" &&
        requestedMode!=="HISTORY"
      ){
        return res.status(400).json({
          ok:false,
          error:"INVALID_OVERVIEW_MODE"
        });
      }

      // ALO_V4825_DRIVER_AUTH

      const {db}=await import("../database/db.js");

      const driverProfile=await db.query<{
        approved:boolean;
        home_workspace:string;
        shared_status_allowed:boolean;
      }>(`
        SELECT
          approved,
          home_workspace,
          (
            approved=TRUE
            AND availability_status IN (
              'ONLINE','BUSY'
            )
            AND last_seen_at>
              NOW()-INTERVAL '3 minutes'
          ) AS shared_status_allowed
        FROM public.alo_driver_profiles
        WHERE staff_user_id=$1
      `,[staff.id]);

      const profile=driverProfile.rows.length===1
        ?driverProfile.rows[0]
        :null;

      const approvedDriver=
        profile?.approved===true;

      const privileged=
        role==="ADMIN" || role==="MANAGER";

      if(!privileged && !approvedDriver){
        return res.status(403).json({
          ok:false,
          error:"ALO_NOW_DRIVER_NOT_APPROVED"
        });
      }

      // Intersection of staff access and driver site.
      // ONLINE profiles retain their permitted sites.

      const driverWorkspaces=
        approvedDriver
          ?allowedWorkspaces.filter(w=>
            profile?.home_workspace==="ONLINE" ||
            profile?.home_workspace===w
          )
          :[];

      const sharedDriverStatus=
        !privileged &&
        approvedDriver &&
        profile?.shared_status_allowed===true &&
        driverWorkspaces.length>0 &&
        requestedMode==="ACTIVE";

      const orders=
        await readOperationalOverviewV4816({
          id:String(staff.id),
          role,
          allowedWorkspaces:privileged
            ?allowedWorkspaces
            :driverWorkspaces,

          mode:requestedMode,

          sharedDriverStatus,

          packingWorkspaces:driverWorkspaces
        });

      return res.json({
        ok:true,
        version:"V4816",
        generatedAt:new Date().toISOString(),
        orders,
        count:orders.length
      });

    }catch(error){

      console.error(
        "ALO_NOW_OPERATIONAL_OVERVIEW_FAILED",
        error instanceof Error
          ?error.name
          :"UNKNOWN"
      );

      return res.status(503).json({
        ok:false,
        error:"OPERATIONAL_OVERVIEW_UNAVAILABLE"
      });
    }
  }
);


export default aloNowRouter;

// ALO_NOW_V2896_ADMIN_ONLY_RELEASE
// ALO_NOW_ADMIN_REQUEST_LIST_V2816
// Authenticated and role-restricted merchant inbox.
// Read-only: no driver assignment, payment or delivery acceptance.

// ALO_NOW_V4073_CANCEL_REQUEST
// Archive unpaid requests after confirmed Shopify closure.
// Paid orders and uncertain Shopify states are never removed.

aloNowRouter.post(
  "/admin/order-requests/:id/cancel",
  requireStaffAuth,
  async (req,res)=>{
    res.setHeader("Cache-Control","no-store");

    const staff=getStaffUser(res);
    const role=String(staff.role??"").toUpperCase();

    if(role!=="ADMIN" && role!=="MANAGER"){
      return res.status(403).json({
        ok:false,error:"FORBIDDEN"
      });
    }

    const id=String(req.params.id??"");

    if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)){
      return res.status(400).json({
        ok:false,error:"INVALID_REQUEST_ID"
      });
    }

    const workspaces=role==="ADMIN"
      ?["AARAU","OLTEN"]
      :(staff.allowedWorkspaces??[]).filter(
        (w:string)=>w==="AARAU"||w==="OLTEN"
      );

    const {db}=await import("../database/db.js");
    const client=await db.connect();

    try{

      await client.query("BEGIN");
      await client.query("SET LOCAL lock_timeout='3s'");
      await client.query("SET LOCAL statement_timeout='10s'");

      const result=await client.query(`
        SELECT id,status,archived_at,workspace
        FROM public.alo_now_order_requests
        WHERE id=$1::uuid
          AND workspace=ANY($2::text[])
        FOR UPDATE
      `,[id,workspaces]);

      const request=result.rows[0];

      if(!request){
        await client.query("ROLLBACK");
        return res.status(404).json({
          ok:false,error:"REQUEST_NOT_FOUND"
        });
      }

      if(request.archived_at){
        await client.query("COMMIT");
        return res.json({ok:true,archived:true});
      }

      const payments=await client.query(`
        SELECT phase,shopify_order_id
        FROM public.alo_now_payment_states
        WHERE request_id=$1::uuid
        FOR UPDATE
      `,[id]);



      // ALO_NOW_V4346_ARCHIVE_COMPLETED
      // Archive completed orders without reversing
      // payments, fulfillment or driver earnings.

      const managementModeV4346=
        String(req.query.mode??"cancel");

      if(
        managementModeV4346!=="cancel" &&
        managementModeV4346!=="archive_completed"
      ){

        await client.query("ROLLBACK");

        return res.status(400).json({
          ok:false,error:"INVALID_MANAGEMENT_MODE"
        });

      }

      if(
        managementModeV4346==="archive_completed"
      ){

        if(
          payments.rows.length!==1 ||
          payments.rows[0].phase!=="PAYMENT_CONFIRMED"
        ){

          await client.query("ROLLBACK");

          return res.status(409).json({
            ok:false,
            error:"Nur abgeschlossene Aufträge können archiviert werden."
          });

        }

        const completedOrderId=String(
          payments.rows[0].shopify_order_id??""
        );

        const completed=await client.query(`
          SELECT
            id,
            delivery_status,
            delivered_at,
            cancelled_at
          FROM alo_now_deliveries
          WHERE shopify_order_id=$1
            AND fulfillment_workspace=$2
          FOR UPDATE
        `,[
          completedOrderId,
          request.workspace
        ]);

        if(
          completed.rows.length!==1 ||
          completed.rows[0].delivery_status!=="DELIVERED" ||
          !completed.rows[0].delivered_at ||
          completed.rows[0].cancelled_at
        ){

          await client.query("ROLLBACK");

          return res.status(409).json({
            ok:false,
            error:"Dieser Auftrag ist noch nicht vollständig zugestellt."
          });

        }

        const workflow=await client.query(`
          SELECT pack_status
          FROM order_fulfillment_workflow
          WHERE shopify_order_id=$1
          FOR UPDATE
        `,[completedOrderId]);

        if(
          workflow.rows.length!==1 ||
          workflow.rows[0].pack_status!=="COMPLETED"
        ){

          throw new Error(
            "PACK_COMPLETION_REQUIRED"
          );

        }

        const {getShopifyOrderById}=
          await import(
            "../integrations/shopify/orders.js"
          );

        const order=
          await getShopifyOrderById(
            completedOrderId
          );

        const attrs=Array.isArray(
          order?.noteAttributes
        )?order.noteAttributes:[];

        const identity=attrs.filter(
          (a:any)=>a.name==="alo_now_request_id"
        );

        if(
          !order ||
          order.id!==completedOrderId ||
          order.cancelledAt ||
          order.displayFinancialStatus!=="PAID" ||
          order.displayFulfillmentStatus!=="FULFILLED" ||
          identity.length!==1 ||
          identity[0].value!==id
        ){

          throw new Error(
            "SHOPIFY_COMPLETION_REVIEW_REQUIRED"
          );

        }

        const archived=await client.query(`
          UPDATE alo_now_order_requests
          SET archived_at=NOW(),
              archived_by=$2,
              archive_reason='ADMIN_CLOSED',
              updated_at=NOW()
          WHERE id=$1::uuid
            AND archived_at IS NULL
          RETURNING id
        `,[id,String(staff.id)]);

        if(archived.rowCount!==1){

          throw new Error(
            "ARCHIVE_CONFLICT"
          );

        }

        await client.query("COMMIT");

        return res.json({

          ok:true,
          archived:true,
          cancelled:false,
          refunded:false,
          requestId:id

        });

      }



      // ALO_NOW_V4352
      // Explicitly authorized completed zero-value
      // test orders. No monetary refund.

      const zeroTestOrdersV4352=new Set([
        "gid://shopify/Order/6602137206868",
        "gid://shopify/Order/6601860710484",
        "gid://shopify/Order/6600830484564",
        "gid://shopify/Order/6594317385812"
      ]);

      if(
        managementModeV4346==="cancel" &&
        payments.rows.length===1 &&
        payments.rows[0].phase==="PAYMENT_CONFIRMED" &&
        zeroTestOrdersV4352.has(
          String(payments.rows[0].shopify_order_id)
        )
      ){

        if(staff.role!=="ADMIN"){
          await client.query("ROLLBACK");

          return res.status(403).json({
            ok:false,
            error:"Nur Administratoren dürfen abgeschlossene Testbestellungen stornieren."
          });
        }

        const orderId=String(
          payments.rows[0].shopify_order_id
        );

        const deliveries=await client.query(`
          SELECT id,delivery_status,delivered_at
          FROM alo_now_deliveries
          WHERE shopify_order_id=$1
            AND fulfillment_workspace=$2
          FOR UPDATE
        `,[orderId,request.workspace]);

        if(
          deliveries.rows.length!==1 ||
          deliveries.rows[0].delivery_status!=="DELIVERED" ||
          !deliveries.rows[0].delivered_at
        ){
          throw new Error("DELIVERY_REVIEW_REQUIRED");
        }

        const finance=await client.query(`
          SELECT id
          FROM alo_now_driver_finance_events
          WHERE order_id=$1
          LIMIT 1
        `,[orderId]);

        if(finance.rows.length){
          throw new Error("FINANCE_REVIEW_REQUIRED");
        }

        const {
          getShopifyOrderById,
          readShopifyCancellationV4341,
          cancelPaidShopifyOrderV4341
        }=await import(
          "../integrations/shopify/orders.js"
        );

        const order=await getShopifyOrderById(orderId);

        const attrs=Array.isArray(order?.noteAttributes)
          ?order.noteAttributes:[];

        const identity=attrs.filter(
          (a:any)=>a.name==="alo_now_request_id"
        );

        if(
          !order ||
          order.id!==orderId ||
          identity.length!==1 ||
          identity[0].value!==id
        ){
          throw new Error("SHOPIFY_ORDER_IDENTITY_MISMATCH");
        }

        const evidence=
          await readShopifyCancellationV4341(orderId);

        for(const money of [
          evidence.totalPriceSet?.shopMoney,
          evidence.totalReceivedSet?.shopMoney,
          evidence.totalRefundedSet?.shopMoney,
          evidence.totalOutstandingSet?.shopMoney
        ]){

          if(
            money?.currencyCode!=="CHF" ||
            !/^0(?:\.0{1,2})?$/.test(
              String(money?.amount??"")
            )
          ){
            throw new Error("ZERO_PAYMENT_NOT_CONFIRMED");
          }

        }

        const cancelled=
          await cancelPaidShopifyOrderV4341(orderId);

        if(
          !cancelled.ok ||
          !cancelled.order?.cancelledAt
        ){

          await client.query("ROLLBACK");

          return res.status(409).json({
            ok:false,
            pending:true,
            error:"Shopify-Stornierung noch in Bearbeitung. Bitte erneut prüfen."
          });

        }

        await client.query(`
          UPDATE alo_now_order_requests
          SET archived_at=NOW(),
              archived_by=$2,
              archive_reason='ADMIN_CLOSED',
              updated_at=NOW()
          WHERE id=$1::uuid
            AND archived_at IS NULL
        `,[id,String(staff.id)]);

        await client.query("COMMIT");

        return res.json({
          ok:true,
          archived:true,
          cancelled:true,
          refundConfirmed:true,
          refundRappen:0,
          requestId:id
        });

      }


      // ALO_NOW_V4344_PAID_CANCEL
      // Existing unpaid cancellation remains unchanged.

      if(payments.rows.some(
        p=>p.shopify_order_id!=null
          || p.phase==="PAYMENT_CONFIRMED"
      )){

        if(
          payments.rows.length!==1 ||
          payments.rows[0].phase!=="PAYMENT_CONFIRMED"
        ){

          await client.query("ROLLBACK");

          return res.status(409).json({
            ok:false,
            error:"PAYMENT_REQUIRES_REVIEW"
          });

        }


        if(
          process.env.ALO_NOW_PAID_CANCEL_ENABLED
            !=="true"
        ){

          await client.query("ROLLBACK");

          return res.status(409).json({
            ok:false,
            error:"Bezahlte Stornierungen sind noch nicht freigegeben. Abgeschlossene Aufträge bitte archivieren."
          });

        }

        const orderId=String(
          payments.rows[0].shopify_order_id??""
        );

        if(
          !/^gid:\/\/shopify\/Order\/[1-9][0-9]*$/.test(orderId)
        ){

          throw new Error(
            "INVALID_SHOPIFY_ORDER_ID"
          );

        }

        const deliveries=await client.query(`
          SELECT
            id,
            fulfillment_workspace,
            delivery_status,
            picked_up_at,
            on_the_way_at,
            delivered_at,
            cancelled_at
          FROM alo_now_deliveries
          WHERE shopify_order_id=$1
          FOR UPDATE
        `,[orderId]);

        if(
          deliveries.rows.length!==1 ||
          deliveries.rows[0].fulfillment_workspace
            !==request.workspace
        ){

          await client.query("ROLLBACK");

          return res.status(409).json({
            ok:false,
            error:"DELIVERY_SCOPE_REVIEW_REQUIRED"
          });

        }

        const delivery=deliveries.rows[0];

        if(
          delivery.delivered_at ||
          delivery.picked_up_at ||
          delivery.on_the_way_at ||
          [
            "PICKED_UP",
            "ON_THE_WAY",
            "DELIVERED"
          ].includes(delivery.delivery_status)
        ){

          await client.query("ROLLBACK");

          return res.status(409).json({
            ok:false,
            error:"Lieferung bereits unterwegs oder zugestellt. Separate Stornierung erforderlich."
          });

        }

        if(![
          "WAITING_FOR_DRIVER",
          "DRIVER_ASSIGNED",
          "READY_FOR_PICKUP",
          "CANCELLED"
        ].includes(delivery.delivery_status)){

          throw new Error(
            "DELIVERY_STATUS_REVIEW_REQUIRED"
          );

        }

        const finance=await client.query(`
          SELECT id
          FROM alo_now_driver_finance_events
          WHERE order_id=$1
          LIMIT 1
        `,[orderId]);

        if(finance.rows.length){

          await client.query("ROLLBACK");

          return res.status(409).json({
            ok:false,
            error:"FINANCE_REVIEW_REQUIRED"
          });

        }

        const {
          getShopifyOrderById,
          cancelPaidShopifyOrderV4341
        }=await import(
          "../integrations/shopify/orders.js"
        );

        const shopifyOrder=
          await getShopifyOrderById(orderId);

        if(
          !shopifyOrder ||
          shopifyOrder.id!==orderId
        ){

          throw new Error(
            "SHOPIFY_ORDER_MISMATCH"
          );

        }

        const attrs=Array.isArray(
          shopifyOrder.noteAttributes
        )
          ?shopifyOrder.noteAttributes
          :[];

        const requestAttrs=attrs.filter(
          (v:any)=>v.name==="alo_now_request_id"
        );

        if(
          requestAttrs.length!==1 ||
          requestAttrs[0].value!==id
        ){

          throw new Error(
            "SHOPIFY_REQUEST_IDENTITY_MISMATCH"
          );

        }

        if(
          !shopifyOrder.cancelledAt &&
          (
            shopifyOrder.displayFinancialStatus!=="PAID" ||
            shopifyOrder.displayFulfillmentStatus!=="UNFULFILLED"
          )
        ){

          throw new Error(
            "SHOPIFY_CANCELLATION_REVIEW_REQUIRED"
          );

        }

        // Stop the local delivery before submitting
        // the irreversible provider cancellation.
        //
        // This is a durable hold. In case of a
        // provider timeout, do not reactivate it
        // automatically.

        const held=await client.query(`
          UPDATE alo_now_deliveries
          SET
            delivery_status='CANCELLED',
            cancelled_at=COALESCE(
              cancelled_at,NOW()
            ),
            updated_at=NOW(),
            version=version+1
          WHERE id=$1
            AND delivered_at IS NULL
            AND picked_up_at IS NULL
            AND on_the_way_at IS NULL
          RETURNING id
        `,[delivery.id]);

        if(held.rowCount!==1){

          throw new Error(
            "DELIVERY_CANCELLATION_CONFLICT"
          );

        }

        await client.query("COMMIT");

        // Separate transaction protects the
        // cancellation request from concurrent
        // admin actions.

        await client.query("BEGIN");

        await client.query(`
          SELECT id
          FROM alo_now_order_requests
          WHERE id=$1::uuid
          FOR UPDATE
        `,[id]);

        const cancelled=
          await cancelPaidShopifyOrderV4341(
            orderId
          );

        if(
          !cancelled.ok ||
          !cancelled.order?.cancelledAt
        ){

          await client.query("ROLLBACK");

          return res.status(409).json({
            ok:false,
            pending:true,
            error:"Shopify-Stornierung noch nicht bestätigt. Lieferung gesperrt. Bitte Status erneut prüfen."
          });

        }

        const finalOrder=cancelled.order;

        const totalMoney=
          finalOrder.totalPriceSet?.shopMoney;

        const refundMoney=
          finalOrder.totalRefundedSet?.shopMoney;

        const total=Number(
          totalMoney?.amount
        );

        const refunded=Number(
          refundMoney?.amount
        );

        const refundConfirmed=
          totalMoney?.currencyCode==="CHF" &&
          refundMoney?.currencyCode==="CHF" &&
          typeof totalMoney?.amount==="string" &&
          typeof refundMoney?.amount==="string" &&
          Number.isFinite(total) &&
          Number.isFinite(refunded) &&
          total>=0 &&
          refunded>=0 &&
          (
            total===0 ||
            (
              finalOrder.displayFinancialStatus==="REFUNDED" &&
              Math.round(refunded*100)>=
                Math.round(total*100)
            )
          );

        if(!refundConfirmed){

          await client.query("ROLLBACK");

          return res.status(409).json({
            ok:false,
            pending:true,
            error:"Shopify-Stornierung bestätigt. Rückerstattung wird noch geprüft. Auftrag bleibt sichtbar."
          });

        }

        await client.query(`
          UPDATE public.alo_now_order_requests
          SET archived_at=NOW(),
              archived_by=$2,
              archive_reason='ADMIN_CLOSED',
              updated_at=NOW()
          WHERE id=$1::uuid
            AND archived_at IS NULL
        `,[id,String(staff.id)]);

        await client.query("COMMIT");

        return res.json({
          ok:true,
          archived:true,
          cancelled:true,
          refundConfirmed:true,
          requestId:id
        });

      }


      if(![
        "PENDING_REVIEW",
        "CONTACTED",
        "DRIVER_OFFERED",
        "DRIVER_ACCEPTED",
        "AWAITING_PAYMENT"
      ].includes(request.status)){
        await client.query("ROLLBACK");
        return res.status(409).json({
          ok:false,error:"ORDER_REQUIRES_SEPARATE_CANCELLATION"
        });
      }

      if(payments.rows.some(payment=>
        payment.shopify_order_id!=null ||
        ![
          "AWAITING_DRIVER",
          "DRIVER_ACCEPTED",
          "AWAITING_PAYMENT"
        ].includes(payment.phase)
      )){
        await client.query("ROLLBACK");
        return res.status(409).json({
          ok:false,error:"PAYMENT_REQUIRES_REVIEW"
        });
      }

      const attempts=await client.query(`
        SELECT status,draft_order_id,checkout_reference::text
        FROM public.alo_now_checkout_attempts
        WHERE request_id=$1::uuid
        FOR UPDATE
      `,[id]);

      // ALO_NOW_V4076_CENTRAL_CANCEL
      if(attempts.rows.length>1){
        await client.query("ROLLBACK");
        return res.status(409).json({
          ok:false,error:"CHECKOUT_REVIEW_REQUIRED"
        });
      }

      if(attempts.rows.length===1){

        const attempt=attempts.rows[0];
        const draftId=String(attempt.draft_order_id??"");

        if(
          attempt.status!=="READY" ||
          payments.rows.length!==1 ||
          payments.rows[0].phase!=="AWAITING_PAYMENT" ||
          !/^gid:\/\/shopify\/DraftOrder\/[1-9][0-9]*$/.test(draftId)
        ){
          await client.query("ROLLBACK");
          return res.status(409).json({
            ok:false,error:"CHECKOUT_REVIEW_REQUIRED"
          });
        }

        const accessToken=await getCheckoutShopifyTokenV3062();

        const rawShop=aloNowCheckoutEnvV3062.shopify.shop
          .replace(/^https?:\/\//,"")
          .replace(/\/$/,"");

        const domain=rawShop.endsWith(".myshopify.com")
          ?rawShop:rawShop+".myshopify.com";

        if(!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(domain)){
          throw new Error("INVALID_SHOP");
        }

        const gql=async(
          query:string,
          variables:Record<string,unknown>
        )=>{

          const response=await fetch(
            `https://${domain}/admin/api/2026-07/graphql.json`,
            {
              method:"POST",
              headers:{
                "Content-Type":"application/json",
                "X-Shopify-Access-Token":accessToken
              },
              body:JSON.stringify({query,variables}),
              signal:AbortSignal.timeout(12000)
            }
          );

          if(!response.ok)
            throw new Error("SHOPIFY_HTTP_"+response.status);

          const result=await response.json();

          if(result.errors?.length || !result.data)
            throw new Error("SHOPIFY_GRAPHQL_ERROR");

          return result.data;
        };

        const before=await gql(`
          query CancelCheck($id:ID!){
            draftOrder(id:$id){
              id status order{id}
              customAttributes{key value}
            }
          }
        `,{id:draftId});

        const draft=before.draftOrder;

        if(!draft ||
           draft.id!==draftId ||
           draft.status!=="OPEN" ||
           draft.order ||
           !Array.isArray(draft.customAttributes)){
          await client.query("ROLLBACK");
          return res.status(409).json({
            ok:false,error:"SHOPIFY_DRAFT_REQUIRES_REVIEW"
          });
        }

        const attrs=draft.customAttributes as {
          key:string;value:string
        }[];

        const requestAttrs=attrs.filter(
          a=>a.key==="alo_now_request_id"
        );

        const checkoutAttrs=attrs.filter(
          a=>a.key==="alo_now_checkout_reference"
        );

        if(requestAttrs.length!==1 ||
           requestAttrs[0].value!==id ||
           checkoutAttrs.length!==1 ||
           checkoutAttrs[0].value!==attempt.checkout_reference){
          throw new Error("DRAFT_IDENTITY_MISMATCH");
        }

        const deleted=await gql(`
          mutation CancelDraft($input:DraftOrderDeleteInput!){
            draftOrderDelete(input:$input){
              deletedId
              userErrors{field message}
            }
          }
        `,{input:{id:draftId}});

        const result=deleted.draftOrderDelete;

        if(!result ||
           !Array.isArray(result.userErrors) ||
           result.userErrors.length!==0 ||
           result.deletedId!==draftId){
          throw new Error("SHOPIFY_DELETE_NOT_CONFIRMED");
        }

        const after=await gql(`
          query VerifyDeleted($id:ID!){
            draftOrder(id:$id){id status order{id}}
          }
        `,{id:draftId});

        if(after.draftOrder!==null){
          throw new Error("SHOPIFY_DRAFT_STILL_EXISTS");
        }

        console.log("ALO_NOW_V4076_DRAFT_CLOSED",id);
      }

      const update=await client.query(`
        UPDATE public.alo_now_order_requests
        SET archived_at=NOW(),
            archived_by=$2,
            archive_reason='ADMIN_CLOSED',
            updated_at=NOW()
        WHERE id=$1::uuid
          AND archived_at IS NULL
        RETURNING id
      `,[id,String(staff.id)]);

      if(update.rowCount!==1)
        throw new Error("ARCHIVE_CONFLICT");

      await client.query("COMMIT");

      return res.json({
        ok:true,
        archived:true,
        requestId:id
      });

    }catch(error){

      await client.query("ROLLBACK").catch(()=>{});

      console.error(
        "ALO NOW V4073 CANCEL",
        error instanceof Error?error.message:"UNKNOWN"
      );

      return res.status(503).json({
        ok:false,error:"CANCELLATION_UNAVAILABLE"
      });

    }finally{
      client.release();
    }
  }
);

aloNowRouter.get(
  "/admin/order-requests",
  requireStaffAuth,
  async (_req, res) => {
    // V3663B_ADMIN_ARCHIVE
    const viewV3663B = String(_req.query.view ?? "active");
    if (viewV3663B !== "active" && viewV3663B !== "archive") {
      return res.status(400).json({
        ok: false, error: "INVALID_REQUEST_VIEW"
      });
    }
    const archiveViewV3663B = viewV3663B === "archive";

    const staffUser = getStaffUser(res);
    const role = String(
      (staffUser as unknown as {role?: string}).role ?? ""
    ).toUpperCase();

    if (role !== "ADMIN" && role !== "MANAGER") {
      return res.status(403).json({
        ok: false,
        error: "FORBIDDEN"
      });
    }

    // ALO_NOW_ADMIN_WORKSPACE_SCOPE_V2818
    const allowedWorkspaces = role === "ADMIN"
      ? ["AARAU", "OLTEN"]
      : (staffUser.allowedWorkspaces ?? []).filter(
          workspace => workspace === "AARAU" || workspace === "OLTEN"
        );

    if (allowedWorkspaces.length === 0) {
      return res.status(403).json({
        ok: false,
        error: "NO_WORKSPACE_ACCESS"
      });
    }

    if (process.env.ALO_NOW_REQUESTS_ENABLED !== "true") {
      return res.status(503).json({
        ok: false,
        error: "ALO_NOW_REQUESTS_NOT_ENABLED"
      });
    }

    try {
      const {db} = await import("../database/db.js");

      const result = await db.query(`
        SELECT
          r.id,
          r.workspace,
          r.status,
          r.delivery_address,

          -- ALO_NOW_V4358_INBOX_HISTORY

          NULLIF(TRIM(CONCAT_WS(' ',
            COALESCE(
              r.delivery_contact->>'firstName',
              r.delivery_contact->>'first_name'
            ),
            COALESCE(
              r.delivery_contact->>'lastName',
              r.delivery_contact->>'last_name'
            )
          )), '') AS contact_full_name,

          COALESCE(
            NULLIF(TRIM(CONCAT_WS(' ',
              COALESCE(
                r.delivery_contact->>'firstName',
                r.delivery_contact->>'first_name'
              ),
              COALESCE(
                r.delivery_contact->>'lastName',
                r.delivery_contact->>'last_name'
              )
            )), ''),
            NULLIF(r.delivery_contact->>'fullName',''),
            NULLIF(r.delivery_contact->>'name',''),
            NULLIF(r.delivery_contact->>'customerName','')
          ) AS customer_name,

          r.archived_at,
          r.archive_reason,
          payment.phase AS payment_phase,
          payment.payment_method,
          payment.shopify_order_id,
          delivery.shopify_order_name,
          delivery.delivery_status,
          delivery.delivered_at,
          delivery.cancelled_at,
          workflow.pack_status,

          COALESCE(
            delivery.delivery_status='DELIVERED'
            AND delivery.delivered_at IS NOT NULL
            AND delivery.cancelled_at IS NULL
            AND workflow.pack_status='COMPLETED'
            AND payment.phase='PAYMENT_CONFIRMED',
            false
          ) AS completed_delivery,

            r.items,
          r.quote_status,
          r.road_distance_km,
          r.quoted_delivery_fee_chf,
          r.verified_subtotal_chf,
            offer.manual_offer_status,
            offer.manual_offer_expires_at,
            offer.manual_offer_version,
          r.created_at
        FROM alo_now_order_requests r

          LEFT JOIN LATERAL (
            SELECT
              p.phase,
              p.payment_method,
              p.shopify_order_id
            FROM alo_now_payment_states p
            WHERE p.request_id=r.id
              AND (
                SELECT COUNT(*)
                FROM alo_now_payment_states pp
                WHERE pp.request_id=r.id
              )=1
            LIMIT 1
          ) payment ON TRUE

          LEFT JOIN alo_now_deliveries delivery
            ON delivery.shopify_order_id=
              payment.shopify_order_id
            AND delivery.fulfillment_workspace=
              r.workspace

          LEFT JOIN order_fulfillment_workflow workflow
            ON workflow.shopify_order_id=
              payment.shopify_order_id

          LEFT JOIN LATERAL (
            SELECT
              o.status AS manual_offer_status,
              o.expires_at AS manual_offer_expires_at,
              o.version AS manual_offer_version
            FROM alo_now_manual_offers o
            WHERE o.request_id = r.id
            ORDER BY o.version DESC
            LIMIT 1
          ) offer ON TRUE
          -- ALO_NOW_V2862_ADMIN_OFFER_STATUS
        WHERE r.workspace = ANY($1::text[])
AND (
  ($2::boolean AND
(
  r.archived_at IS NOT NULL
  OR COALESCE(
    delivery.delivery_status='DELIVERED'
    AND delivery.delivered_at IS NOT NULL
    AND delivery.cancelled_at IS NULL
    AND workflow.pack_status='COMPLETED'
    AND payment.phase='PAYMENT_CONFIRMED',
    false
  )
  OR r.status IN (
    'EXPIRED', 'REJECTED', 'CANCELLED',
    'DELIVERED', 'COMPLETED'
  )
  OR (
    r.status IN (
      'PENDING_REVIEW', 'CONTACTED',
      'DRIVER_OFFERED', 'DRIVER_ACCEPTED'
    )
    AND r.created_at < NOW() - INTERVAL '24 hours'
    AND r.delivery_contact IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM alo_now_checkout_attempts ca
      WHERE ca.request_id = r.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM alo_now_merchant_acceptances ma
      WHERE ma.request_id = r.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM alo_now_manual_offers mo
      WHERE mo.request_id = r.id
        AND (
          mo.status = 'ACCEPTED'
          OR (
            mo.status = 'OFFERED'
            AND mo.expires_at > NOW()
          )
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM alo_now_payment_states ps
      WHERE ps.request_id = r.id
        AND ps.phase IN (
          'PAYMENT_CONFIRMED', 'CASH_CONFIRMED'
        )
    )
  )
)
)
  OR
  (NOT $2::boolean
 AND r.archived_at IS NULL
 AND NOT COALESCE(
    delivery.delivery_status='DELIVERED'
    AND delivery.delivered_at IS NOT NULL
    AND delivery.cancelled_at IS NULL
    AND workflow.pack_status='COMPLETED'
    AND payment.phase='PAYMENT_CONFIRMED',
    false
  )
 AND NOT
(
  r.status IN (
    'EXPIRED', 'REJECTED', 'CANCELLED',
    'DELIVERED', 'COMPLETED'
  )
  OR (
    r.status IN (
      'PENDING_REVIEW', 'CONTACTED',
      'DRIVER_OFFERED', 'DRIVER_ACCEPTED'
    )
    AND r.created_at < NOW() - INTERVAL '24 hours'
    AND r.delivery_contact IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM alo_now_checkout_attempts ca
      WHERE ca.request_id = r.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM alo_now_merchant_acceptances ma
      WHERE ma.request_id = r.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM alo_now_manual_offers mo
      WHERE mo.request_id = r.id
        AND (
          mo.status = 'ACCEPTED'
          OR (
            mo.status = 'OFFERED'
            AND mo.expires_at > NOW()
          )
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM alo_now_payment_states ps
      WHERE ps.request_id = r.id
        AND ps.phase IN (
          'PAYMENT_CONFIRMED', 'CASH_CONFIRMED'
        )
    )
  )
)
)
)
        ORDER BY
          CASE WHEN $2::boolean THEN
            COALESCE(
              delivery.delivered_at,
              r.archived_at,
              r.created_at
            )
          ELSE r.created_at END DESC,
          r.id DESC
        LIMIT 100
      `, [allowedWorkspaces, archiveViewV3663B]);

      // V2890: Display actual capacity only after the new schema has been applied.
      const capacityByRequest = new Map<string, {
        fulfillment_method:string;
        capacity_confirmed_until:Date;
        merchant_capacity_active:boolean;
      }>();
      const capacityTable = await db.query<{present:boolean}>(
        "SELECT to_regclass('public.alo_now_merchant_acceptances') IS NOT NULL AS present"
      );
      if (capacityTable.rows[0]?.present === true && result.rows.length > 0) {
        const ids = result.rows.map(row => String(row.id));
        const capacities = await db.query<{
          request_id:string;
          fulfillment_method:string;
          capacity_confirmed_until:Date;
          merchant_capacity_active:boolean;
        }>(`SELECT request_id::text AS request_id,fulfillment_method,
                    capacity_confirmed_until,
                    (capacity_confirmed_at <= clock_timestamp() AND
                     capacity_confirmed_until > clock_timestamp()) AS merchant_capacity_active
             FROM alo_now_merchant_acceptances
             WHERE request_id=ANY($1::uuid[])`, [ids]);
        for (const capacity of capacities.rows) {
          capacityByRequest.set(capacity.request_id, capacity);
        }
      }
      res.setHeader("Cache-Control","no-store");

      return res.json({
        ok: true,
        requests: result.rows.map(row => {
          const capacity = capacityByRequest.get(String(row.id));
          return {
            ...row,
            fulfillment_method: capacity?.fulfillment_method ?? null,
            capacity_confirmed_until: capacity?.capacity_confirmed_until ?? null,
            merchant_capacity_active: capacity?.merchant_capacity_active ?? false
          };
        })
      });
    } catch (error) {
      console.error(
        "ALO NOW ADMIN REQUEST LIST FAILED",
        error
      );

      return res.status(503).json({
        ok: false,
        error: "ADMIN_REQUEST_LIST_UNAVAILABLE"
      });
    }
  }
);

// ALO_NOW_V2890_INTERNAL_DELIVERY_CAPACITY_ROUTE
// Merchant capacity reservation only. Never dispatches, charges, or creates orders.
aloNowRouter.patch(
  "/admin/order-requests/:id/accept-delivery",
  requireStaffAuth,
  async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const staff = getStaffUser(res);
    const role = String((staff as { role?: string }).role ?? "").toUpperCase();
    if (role !== "ADMIN" && role !== "MANAGER") {
      return res.status(403).json({ok:false,error:"FORBIDDEN"});
    }
    if (process.env.ALO_NOW_REQUESTS_ENABLED !== "true" ||
        process.env.ALO_NOW_INTERNAL_CAPACITY_ENABLED !== "true") {
      return res.status(503).json({ok:false,error:"CAPACITY_NOT_ENABLED"});
    }
    const requestId = String(req.params.id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId) ||
        req.body?.method !== "INTERNAL_DELIVERY" ||
        req.body?.capacityMinutes !== 15) {
      return res.status(400).json({ok:false,error:"INVALID_CAPACITY_REQUEST"});
    }
    const identity = staff as {id:string|number;allowedWorkspaces?:string[]};
    const workspaces = role === "ADMIN" ? ["AARAU", "OLTEN"] :
      (identity.allowedWorkspaces ?? []).filter(w => w === "AARAU" || w === "OLTEN");
    if (workspaces.length === 0) {
      return res.status(403).json({ok:false,error:"NO_WORKSPACE_ACCESS"});
    }
    const {db} = await import("../database/db.js");
    const client = await db.connect();
    let transaction = false;
    try {
      await client.query("BEGIN");
      transaction = true;
      const table = await client.query<{present:boolean}>(
        "SELECT to_regclass('public.alo_now_merchant_acceptances') IS NOT NULL AS present"
      );
      if (table.rows[0]?.present !== true) {
        await client.query("ROLLBACK"); transaction = false;
        return res.status(503).json({ok:false,error:"CAPACITY_SCHEMA_NOT_READY"});
      }
      const request = await client.query<{
        id:string; status:string; quote_status:string; driver_user_id:string|null;
        reservation_expires_at:Date|null;
      }>(`SELECT id,status,quote_status,driver_user_id,reservation_expires_at
          FROM alo_now_order_requests WHERE id=$1 AND workspace=ANY($2::text[])
          FOR UPDATE`, [requestId, workspaces]);
      const item = request.rows[0];
      if (!item) {
        await client.query("ROLLBACK"); transaction = false;
        return res.status(404).json({ok:false,error:"REQUEST_NOT_FOUND"});
      }
      if (!["PENDING_REVIEW","CONTACTED"].includes(item.status) ||
          item.quote_status !== "MANUAL_APPROVAL" ||
          item.driver_user_id !== null) {
        await client.query("ROLLBACK"); transaction = false;
        return res.status(409).json({ok:false,error:"REQUEST_NOT_ELIGIBLE"});
      }
      const previous = await client.query<{assigned_driver_id:string|null}>(
        "SELECT assigned_driver_id FROM alo_now_merchant_acceptances WHERE request_id=$1 FOR UPDATE",
        [requestId]
      );
      if (previous.rows[0]?.assigned_driver_id != null) {
        await client.query("ROLLBACK"); transaction = false;
        return res.status(409).json({ok:false,error:"DRIVER_ALREADY_ASSIGNED"});
      }
      const result = await client.query<{capacity_confirmed_until:Date}>(`
        INSERT INTO alo_now_merchant_acceptances
          (request_id, fulfillment_method, assigned_driver_id, accepted_by,
           capacity_confirmed_at, capacity_confirmed_until)
        VALUES ($1,'INTERNAL_DELIVERY',NULL,$2,clock_timestamp(),
                clock_timestamp()+INTERVAL '15 minutes')
        ON CONFLICT (request_id) DO UPDATE
          SET fulfillment_method='INTERNAL_DELIVERY',assigned_driver_id=NULL,
              accepted_by=EXCLUDED.accepted_by,
              capacity_confirmed_at=EXCLUDED.capacity_confirmed_at,
              capacity_confirmed_until=EXCLUDED.capacity_confirmed_until
        WHERE alo_now_merchant_acceptances.assigned_driver_id IS NULL
        RETURNING capacity_confirmed_until`, [requestId,String(identity.id)]);
      if (result.rowCount !== 1) {
        await client.query("ROLLBACK"); transaction = false;
        return res.status(409).json({ok:false,error:"CAPACITY_CONFLICT"});
      }
      await client.query("COMMIT"); transaction = false;
      return res.json({ok:true,action:"INTERNAL_CAPACITY_CONFIRMED",
        capacityConfirmedUntil:result.rows[0].capacity_confirmed_until});
    } catch (_error) {
      if (transaction) await client.query("ROLLBACK").catch(() => undefined);
      console.error("ALO NOW V2890 CAPACITY RESERVATION FAILED");
      return res.status(503).json({ok:false,error:"CAPACITY_UNAVAILABLE"});
    } finally {
      client.release();
    }
  }
);

// ALO_NOW_V2849_ADMIN_MANUAL_OFFER_ROUTE
// Disabled by default. No payment or Shopify order creation.
aloNowRouter.post(
  "/admin/order-requests/:id/manual-offer",
  requireStaffAuth,
  async (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    const user = getStaffUser(res);
    const role = String(
      (user as { role?: string }).role ?? ""
    ).toUpperCase();

    if (role !== "ADMIN" && role !== "MANAGER") {
      return res.status(403).json({
        ok: false,
        error: "ADMIN_REQUIRED"
      });
    }

    if (
      process.env.ALO_NOW_REQUESTS_ENABLED !== "true" ||
      process.env.ALO_NOW_MANUAL_OFFERS_ENABLED !== "true"
    ) {
      return res.status(503).json({
        ok: false,
        error: "MANUAL_OFFERS_NOT_ENABLED"
      });
    }

    const body = req.body ?? {};

    if (
      typeof body.deliveryFeeCHF !== "string" ||
      typeof body.extraFeeCHF !== "string" ||
      (body.extraReason != null &&
       typeof body.extraReason !== "string")
    ) {
      return res.status(400).json({
        ok: false,
        error: "INVALID_OFFER_INPUT"
      });
    }

    const identity = user as {
      id: string | number;
      defaultWorkspace?: string | null;
      allowedWorkspaces?: string[];
    };

    // ALO_NOW_V2862_SCOPE_MATCH_ADMIN_INBOX
    const allowedWorkspaces = role === "ADMIN"
      ? ["AARAU", "OLTEN"]
      : (identity.allowedWorkspaces ?? []).filter(
          workspace =>
            workspace === "AARAU" || workspace === "OLTEN"
        );

    try {
      const { createAloNowManualOfferV2848 } =
        await import(
          "../modules/aloNow/aloNowManualOfferService.v2848.js"
        );

      const result = await createAloNowManualOfferV2848({
        requestId: String(req.params.id ?? ""),
        staffUserId: String(identity.id),
        allowedWorkspaces,
        deliveryFeeCHF: body.deliveryFeeCHF,
        extraFeeCHF: body.extraFeeCHF,
        extraReason: body.extraReason ?? null
      });

      return res.status(201).json(result);
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "UNKNOWN";

      const badInput = new Set([
        "INVALID_OFFER_IDENTITY",
        "INVALID_CHF_AMOUNT",
        "INVALID_CHF_TOTAL",
        "SUBTOTAL_OUT_OF_RANGE",
        "FEE_OUT_OF_RANGE",
          "DELIVERY_FEE_BELOW_MINIMUM",
          "INVALID_VERIFIED_SUBTOTAL",
        "EXTRA_REASON_TOO_LONG",
        "EXTRA_REASON_REQUIRED",
        "TOTAL_OVERFLOW"
      ]);

      if (badInput.has(reason)) {
        return res.status(400).json({
          ok: false,
          error: reason
        });
      }

      if (
        reason === "REQUEST_NOT_ELIGIBLE" ||
        reason === "ACTIVE_OFFER_ALREADY_EXISTS"
      ) {
        return res.status(409).json({
          ok: false,
          error: reason
        });
      }

      if (
        reason === "REQUEST_NOT_FOUND" ||
        reason === "WORKSPACE_NOT_ALLOWED"
      ) {
        return res.status(404).json({
          ok: false,
          error: "REQUEST_NOT_FOUND"
        });
      }

      console.error(
        "ALO NOW MANUAL OFFER FAILURE",
        reason === "UNKNOWN" ? "UNKNOWN" : "SERVER_ERROR"
      );

      return res.status(503).json({
        ok: false,
        error: "MANUAL_OFFER_UNAVAILABLE"
      });
    }
  }
);

// ALO_NOW_V2912_ISOLATED_CUSTOMER_API
// ALO_NOW_V2851_CUSTOMER_MANUAL_DECISION
// Stores customer decision only. Does not release checkout.
aloNowRouter.post(
  "/order-requests/:id/manual-offer/:offerId/decision",
  async (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    if (
      process.env.ALO_NOW_REQUESTS_ENABLED !== "true" ||
      process.env.ALO_NOW_MANUAL_OFFERS_ENABLED !== "true"
    ) {
      return res.status(503).json({
        ok: false,
        error: "MANUAL_OFFERS_NOT_ENABLED",
        checkoutAllowed: false
      });
    }

    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    const requestId = String(req.params.id ?? "");
    const offerId = String(req.params.offerId ?? "");
    const token = req.body?.statusToken;
    const decision = req.body?.decision;
    const version = req.body?.version;

    if (
      !uuid.test(requestId) ||
      !uuid.test(offerId) ||
      typeof token !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      !["ACCEPT", "DECLINE"].includes(decision) ||
      !Number.isSafeInteger(version) ||
      version < 1
    ) {
      return res.status(400).json({
        ok: false,
        error: "INVALID_MANUAL_DECISION",
        checkoutAllowed: false
      });
    }

    const { createHash } = await import("node:crypto");
    const { db } = await import("../database/db.js");

    const digest = createHash("sha256")
      .update(token)
      .digest("hex");

    const client = await db.connect();
    let inTransaction = false;
    let releasedV4020 = false;

    try {
      await client.query("BEGIN");
      inTransaction = true;
      await client.query(
        "SET LOCAL lock_timeout = '3s'"
      );
      await client.query(
        "SET LOCAL statement_timeout = '12s'"
      );

      const request = await client.query<{
        status: string;
        quote_status: string;
      }>(`
        SELECT status, quote_status
        FROM alo_now_order_requests
        WHERE id = $1
          AND customer_status_token_hash = $2
          AND archived_at IS NULL
        FOR UPDATE
      `, [requestId, digest]);

      const row = request.rows[0];

      if (!row) {
        await client.query("ROLLBACK");
        inTransaction = false;
        return res.status(404).json({
          ok: false,
          error: "REQUEST_NOT_FOUND",
          checkoutAllowed: false
        });
      }

      if (
        row.quote_status !== "MANUAL_APPROVAL" ||
        !["PENDING_REVIEW", "CONTACTED"]
          .includes(row.status)
      ) {
        await client.query("ROLLBACK");
        inTransaction = false;
        return res.status(409).json({
          ok: false,
          error: "REQUEST_NOT_ELIGIBLE",
          checkoutAllowed: false
        });
      }

      const result = await client.query<{
        status: string;
        still_valid: boolean;
      }>(`
        SELECT status,
               (expires_at > clock_timestamp()) AS still_valid
        FROM alo_now_manual_offers
        WHERE id = $1
          AND request_id = $2
          AND version = $3
        FOR UPDATE
      `, [offerId, requestId, version]);

      const offer = result.rows[0];

      if (!offer ||
          offer.status !== "OFFERED" ||
          offer.still_valid !== true) {
        await client.query("ROLLBACK");
        inTransaction = false;
        return res.status(409).json({
          ok: false,
          error: "OFFER_NOT_ACTIVE",
          checkoutAllowed: false
        });
      }

      const nextStatus =
        decision === "ACCEPT"
          ? "ACCEPTED"
          : "DECLINED";

      await client.query(`
        UPDATE alo_now_manual_offers
        SET status = $4,
            accepted_at = CASE
              WHEN $4 = 'ACCEPTED' THEN NOW()
              ELSE NULL
            END
        WHERE id = $1
          AND request_id = $2
          AND version = $3
          AND status = 'OFFERED'
      `, [offerId, requestId, version, nextStatus]);

      // V4020_MANUAL_AUTO_CHECKOUT
      let paymentCreated = false;

      if (decision === "ACCEPT") {

        const eligible = await client.query(`
          SELECT o.created_by_staff_user_id::text AS staff_id
          FROM public.alo_now_order_requests r
          JOIN public.alo_now_manual_offers o
            ON o.request_id = r.id
          JOIN public.staff_users u
            ON u.id::text = o.created_by_staff_user_id::text
          WHERE r.id = $1::uuid
            AND r.archived_at IS NULL
            AND r.workspace = 'AARAU'
            AND r.quote_status = 'MANUAL_APPROVAL'
            AND r.status = 'CONTACTED'
            AND r.driver_user_id IS NULL
            AND r.delivery_contact IS NOT NULL
            AND r.verified_at IS NOT NULL
            AND r.verified_subtotal_chf > 0
            AND o.id = $2::uuid
            AND o.version = $3
            AND o.status = 'ACCEPTED'
            AND o.version = (
              SELECT MAX(latest.version)
              FROM public.alo_now_manual_offers latest
              WHERE latest.request_id = r.id
            )
            AND o.subtotal_chf = r.verified_subtotal_chf
            AND o.delivery_fee_chf >= 12.90
            AND o.extra_fee_chf >= 0
            AND o.total_chf = o.subtotal_chf
                + o.delivery_fee_chf + o.extra_fee_chf
            AND u.active = TRUE
            AND (
              u.role = 'ADMIN'
              OR (
                u.role = 'MANAGER'
                AND u.allowed_workspaces ? r.workspace
              )
            )
            AND NOT EXISTS (
              SELECT 1
              FROM public.alo_now_merchant_acceptances m
              WHERE m.request_id = r.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM public.alo_now_checkout_attempts a
              WHERE a.request_id = r.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM public.alo_now_payment_states pay
              WHERE pay.request_id = r.id
                AND (
                  pay.phase NOT IN (
                    'AWAITING_DRIVER', 'DRIVER_ACCEPTED'
                  )
                  OR pay.payment_method IS NOT NULL
                  OR pay.shopify_order_id IS NOT NULL
                )
            )
        `, [requestId, offerId, version]);

        if (eligible.rowCount !== 1) {
          throw new Error("MANUAL_CAPACITY_NOT_ELIGIBLE");
        }

        const staffId = eligible.rows[0].staff_id;

        await client.query(`
          INSERT INTO public.alo_now_merchant_acceptances (
            request_id,
            fulfillment_method,
            assigned_driver_id,
            accepted_by,
            capacity_confirmed_at,
            capacity_confirmed_until
          )
          VALUES (
            $1, 'INTERNAL_DELIVERY', NULL, $2,
            NOW(), NOW() + INTERVAL '15 minutes'
          )
        `, [requestId, staffId]);

        const payment = await client.query(`
          UPDATE public.alo_now_payment_states
          SET phase = 'AWAITING_PAYMENT',
              payment_method = 'ONLINE',
              version = version + 1,
              updated_at = NOW()
          WHERE request_id = $1
            AND phase IN (
              'AWAITING_DRIVER', 'DRIVER_ACCEPTED'
            )
            AND payment_method IS NULL
            AND shopify_order_id IS NULL
          RETURNING request_id
        `, [requestId]);

        if (payment.rowCount === 0) {
          const {randomUUID} = await import("node:crypto");

          await client.query(`
            INSERT INTO public.alo_now_payment_states (
              id, request_id, phase, payment_method
            )
            VALUES ($1,$2,'AWAITING_PAYMENT','ONLINE')
          `, [randomUUID(), requestId]);
        }

        paymentCreated = true;
      }

      await client.query("COMMIT");
      inTransaction = false;

      // Never hold a database connection while preparing Shopify.
      client.release();
      releasedV4020 = true;

      const checkout = paymentCreated
        ? await prepareCheckoutAfterClaimV3590(requestId)
        : {attempted:false,prepared:false};

      return res.status(200).json({
        ok: true,
        requestId,
        offerId,
        version,
        status: nextStatus,
        checkoutAllowed: checkout.prepared,
        checkoutPrepared: checkout.prepared,
        paymentCreated
      });
    } catch (error) {
      if (inTransaction) {
        await client.query("ROLLBACK");
      }

      console.error(
        "ALO NOW MANUAL DECISION FAILURE",
        error instanceof Error ? error.name : "UNKNOWN"
      );

      return res.status(503).json({
        ok: false,
        error: "MANUAL_DECISION_UNAVAILABLE",
        checkoutAllowed: false
      });
    } finally {
      if (!releasedV4020) client.release();
    }
  }
);



// ALO_NOW_V4231_FEEDBACK_API

aloNowRouter.post(
  "/order-requests/:id/feedback",
  async(req,res)=>{

    res.setHeader("Cache-Control","no-store");

    if(process.env.ALO_NOW_REQUESTS_ENABLED!=="true"){
      return res.status(503).json({ok:false});
    }

    const id=String(req.params.id??"");
    const token=req.body?.statusToken;

    const driver=req.body?.driverRating??null;
    const service=req.body?.serviceRating??null;
    const readOnly=req.body?.readOnly===true;

    const rawComment=req.body?.comment;

    const comment=
      typeof rawComment==="string"
        ? rawComment.trim()
        : null;

    const valid=(v:unknown)=>
      v===null ||
      (
        typeof v==="number" &&
        Number.isInteger(v) &&
        v>=1 && v<=5
      );

    if(
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
      typeof token!=="string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      !valid(driver) ||
      !valid(service) ||
      (
        rawComment!==undefined &&
        rawComment!==null &&
        typeof rawComment!=="string"
      ) ||
      (comment!==null && comment.length>500) ||
      (
        !readOnly &&
        driver===null &&
        service===null &&
        !comment
      )
    ){
      return res.status(400).json({
        ok:false,
        error:"INVALID_FEEDBACK"
      });
    }

    try{

      const {createHash}=await import("node:crypto");

      const {db}=await import("../database/db.js");

      const digest=createHash("sha256")
        .update(token)
        .digest("hex");

      const eligible=`
        WITH eligible AS (
          SELECT
            r.id AS request_id,
            d.id AS delivery_id,
            d.assigned_driver_user_id
              AS driver_user_id,
            d.shopify_order_id
          FROM alo_now_order_requests r
          JOIN alo_now_payment_states p
            ON p.request_id=r.id
          JOIN alo_now_deliveries d
            ON d.shopify_order_id=p.shopify_order_id
          WHERE r.id=$1::uuid
            AND r.customer_status_token_hash=$2
            AND r.archived_at IS NULL
            AND r.workspace=d.fulfillment_workspace
            AND p.phase='PAYMENT_CONFIRMED'
            AND p.payment_method='ONLINE'
            AND d.delivery_status='DELIVERED'
            AND d.assigned_driver_user_id IS NOT NULL
            AND d.delivered_at >
              NOW()-INTERVAL '7 days'
          LIMIT 2
        )
      `;

      if(readOnly){

        const result=await db.query(
          eligible+`
            SELECT
              f.rating,
              f.service_rating,
              f.comment
            FROM eligible e
            LEFT JOIN alo_now_driver_feedback f
              ON f.request_id=e.request_id
              AND f.delivery_id=e.delivery_id
              AND f.driver_user_id=e.driver_user_id
            WHERE (SELECT count(*) FROM eligible)=1
          `,[id,digest]
        );

        if(result.rows.length!==1){
          return res.status(404).json({
            ok:false,
            error:"FEEDBACK_NOT_AVAILABLE"
          });
        }

        const row=result.rows[0];

        return res.json({
          ok:true,
          driverRating:row.rating,
          serviceRating:row.service_rating,
          comment:row.comment
        });

      }

      const saved=await db.query(
        eligible+`
          INSERT INTO alo_now_driver_feedback (
            request_id,
            delivery_id,
            driver_user_id,
            shopify_order_id,
            rating,
            service_rating,
            comment
          )
          SELECT
            request_id,
            delivery_id,
            driver_user_id,
            shopify_order_id,
            $3::smallint,
            $4::smallint,
            $5::text
          FROM eligible
          WHERE (SELECT count(*) FROM eligible)=1

          ON CONFLICT(request_id) DO UPDATE
          SET
            rating=COALESCE(
              EXCLUDED.rating,
              alo_now_driver_feedback.rating
            ),
            service_rating=COALESCE(
              EXCLUDED.service_rating,
              alo_now_driver_feedback.service_rating
            ),
            comment=COALESCE(
              EXCLUDED.comment,
              alo_now_driver_feedback.comment
            ),
            updated_at=NOW()
          WHERE
            alo_now_driver_feedback.delivery_id
              =EXCLUDED.delivery_id
            AND alo_now_driver_feedback.driver_user_id
              =EXCLUDED.driver_user_id
            AND alo_now_driver_feedback.shopify_order_id
              =EXCLUDED.shopify_order_id

          RETURNING rating,service_rating,comment
        `,[id,digest,driver,service,comment]
      );

      if(saved.rows.length!==1){
        return res.status(404).json({
          ok:false,
          error:"FEEDBACK_NOT_AVAILABLE"
        });
      }

      const row=saved.rows[0];

      return res.json({
        ok:true,
        driverRating:row.rating,
        serviceRating:row.service_rating,
        comment:row.comment
      });

    }catch(error){

      console.error(
        "ALO_NOW_FEEDBACK_ERROR",
        error instanceof Error
          ? error.name:"UNKNOWN"
      );

      return res.status(503).json({
        ok:false,
        error:"FEEDBACK_UNAVAILABLE"
      });

    }
  }
);





// ALO_NOW_V4836C_CUSTOMER_TIP_STATUS
// Payment activation remains disabled until
// provider reconciliation is implemented.

aloNowRouter.post(
  "/order-requests/:id/tip-status",
  async(req,res)=>{

    res.setHeader("Cache-Control","no-store");

    if(process.env.ALO_NOW_REQUESTS_ENABLED!=="true"){
      return res.status(503).json({ok:false});
    }

    const id=String(req.params.id??"");
    const token=req.body?.statusToken;

    if(
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
      typeof token!=="string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(token)
    ){
      return res.status(400).json({
        ok:false,error:"INVALID_TIP_REQUEST"
      });
    }

    try{

      const {createHash}=await import("node:crypto");
      const {db}=await import("../database/db.js");

      const digest=createHash("sha256")
        .update(token)
        .digest("hex");

      const result=await db.query(`
        SELECT
          d.id AS delivery_id,
          t.amount_rappen,
          t.refunded_rappen,
          t.payment_status,
          t.paid_at,
          t.capture_reference,
          t.checkout_url,
          t.draft_order_id,
          d.delivered_at
        FROM alo_now_order_requests r
        JOIN alo_now_payment_states p
          ON p.request_id=r.id
        JOIN alo_now_deliveries d
          ON d.shopify_order_id=p.shopify_order_id
        JOIN order_fulfillment_workflow w
          ON w.shopify_order_id=d.shopify_order_id
        LEFT JOIN alo_now_tip_payments_v4836 t
          ON t.request_id=r.id
          AND t.delivery_id=d.id
          AND t.original_order_id=d.shopify_order_id
          AND t.driver_user_id=d.assigned_driver_user_id
          AND t.workspace=d.fulfillment_workspace
        WHERE r.id=$1::uuid
          AND r.customer_status_token_hash=$2
          AND r.workspace=d.fulfillment_workspace
          AND r.workspace IN ('AARAU','OLTEN')
          AND p.phase='PAYMENT_CONFIRMED'
          AND p.payment_method='ONLINE'
          AND d.delivery_status='DELIVERED'
          AND d.delivered_at IS NOT NULL
          AND d.cancelled_at IS NULL
          AND d.assigned_driver_user_id IS NOT NULL
          AND w.pack_status='COMPLETED'
          AND (
            d.delivered_at>NOW()-INTERVAL '7 days'
            OR t.request_id IS NOT NULL
          )
          AND (
            r.archived_at IS NULL
            OR r.archive_reason='ADMIN_CLOSED'
          )
          AND (
            SELECT COUNT(*)
            FROM alo_now_payment_states ps
            WHERE ps.request_id=r.id
          )=1
        LIMIT 2
      `,[id,digest]);

      if(result.rows.length!==1){
        return res.status(404).json({
          ok:false,error:"TIP_NOT_ELIGIBLE"
        });
      }

      const row=result.rows[0];

      // ALO_NOW_V4836G2_CUSTOMER_CHECKOUT

      const enabled=
        process.env.ALO_NOW_TIP_CHECKOUT_ENABLED==="true" &&
        process.env.ALO_NOW_TIP_RECONCILIATION_READY==="true" &&
        ["true","false"].includes(
          process.env.ALO_NOW_TIP_TAXABLE??""
        );

      const deliveredTime=
        new Date(row.delivered_at).getTime();

      const age=Date.now()-deliveredTime;

      const withinWindow=
        Number.isFinite(deliveredTime) &&
        age>=0 &&
        age<7*24*60*60*1000;

      if(row.payment_status==null){

        return res.json({
          ok:true,
          currency:"CHF",
          paymentStatus:"NOT_CREATED",
          checkoutAvailable:enabled && withinWindow,
          amountRappen:null
        });

      }

      let paymentStatus=String(row.payment_status);

      if(paymentStatus==="RESERVED"){
        paymentStatus="CREATING";
      }

      let checkoutUrl:string|null=null;

      if(paymentStatus==="CREATE_UNCERTAIN"){
        paymentStatus="PAYMENT_REVIEW";
      }

      if(paymentStatus==="CHECKOUT_READY"){

        const {env}=await import(
          "../config/env.js"
        );

        const {
          safeTipUrlV4836
        }=await import(
          "../modules/aloNow/aloNowTipCheckout.v4836.js"
        );

        let shop=env.shopify.shop.trim();

        if(shop.startsWith("https://")){
          shop=shop.slice(8);
        }

        if(shop.startsWith("http://")){
          shop=shop.slice(7);
        }

        while(shop.endsWith("/")){
          shop=shop.slice(0,-1);
        }

        const domain=shop.endsWith(".myshopify.com")
          ?shop
          :shop+".myshopify.com";

        const draftId=
          String(row.draft_order_id??"");

        const prefix="gid://shopify/DraftOrder/";

        const numericId=draftId.startsWith(prefix)
          ?draftId.slice(prefix.length)
          :"";

        const validDraft=
          /^[1-9][0-9]*$/.test(numericId);

        if(enabled && withinWindow && validDraft){

          checkoutUrl=safeTipUrlV4836(
            row.checkout_url,
            domain
          );
        }

        paymentStatus=checkoutUrl
          ?"AWAITING_PAYMENT"
          :"PAYMENT_REVIEW";
      }

      if(
        ["PAID","PARTIALLY_REFUNDED","REFUNDED"]
          .includes(paymentStatus) &&
        (!row.paid_at || !row.capture_reference)
      ){
        paymentStatus="PAYMENT_REVIEW";
      }

      return res.json({
        ok:true,
        currency:"CHF",
        checkoutAvailable:false,
        paymentStatus,
        ...(checkoutUrl?{checkoutUrl}:{}),
        amountRappen:Number(row.amount_rappen),
        refundedRappen:Number(row.refunded_rappen??0)
      });

    }catch{

      return res.status(503).json({
        ok:false,error:"TIP_STATUS_UNAVAILABLE"
      });

    }
  }
);

// Checkout protected by independent release switches.
aloNowRouter.post(
  "/order-requests/:id/tip-checkout",
  async(req,res)=>{

    res.setHeader("Cache-Control","no-store");

    if(
      process.env.ALO_NOW_REQUESTS_ENABLED!=="true" ||
      process.env.ALO_NOW_TIP_CHECKOUT_ENABLED!=="true" ||
      process.env.ALO_NOW_TIP_RECONCILIATION_READY!=="true" ||
      !["true","false"].includes(
        process.env.ALO_NOW_TIP_TAXABLE??""
      )
    ){
      return res.status(503).json({
        ok:false,
        checkoutAvailable:false,
        error:"TIP_CHECKOUT_NOT_ENABLED"
      });
    }

    const id=String(req.params.id??"");
    const token=req.body?.statusToken;
    const amount=req.body?.amountRappen;

    try{

      const {
        validTipAmountV4836,
        reserveAndCreateTipV4836
      }=await import(
        "../modules/aloNow/aloNowTipCheckout.v4836.js"
      );

      if(
        !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
        typeof token!=="string" ||
        !/^[A-Za-z0-9_-]{43}$/.test(token) ||
        !validTipAmountV4836(amount)
      ){
        return res.status(400).json({
          ok:false,
          error:"INVALID_TIP_REQUEST"
        });
      }

      const result=await reserveAndCreateTipV4836(
        id,
        token,
        amount
      );

      return res.json(result);

    }catch(error){

      const message=error instanceof Error
        ?error.message
        :"UNKNOWN_ERROR";

      if(
        message==="TIP_ALREADY_EXISTS_OR_NOT_ELIGIBLE"
      ){
        return res.status(409).json({
          ok:false,
          checkoutAvailable:false,
          error:"TIP_STATUS_REFRESH_REQUIRED"
        });
      }

      if(message==="INVALID_TIP_REQUEST"){
        return res.status(400).json({
          ok:false,
          error:"INVALID_TIP_REQUEST"
        });
      }

      return res.status(503).json({
        ok:false,
        checkoutAvailable:false,
        error:"TIP_CHECKOUT_UNAVAILABLE"
      });
    }
  }
);


// ALO_NOW_V4836K_ADMIN_TIP_AUDIT
// Admin-only reconciliation.
// No charges, refunds or payouts executed.

aloNowRouter.post(
  "/admin/tips/reconcile",
  requireStaffAuth,
  async(req,res)=>{

    res.setHeader("Cache-Control","no-store");

    try{

      const staff=getStaffUser(res);

      if(
        String(staff.role??"").toUpperCase()
          !=="ADMIN"
      ){
        return res.status(403).json({
          ok:false,error:"FORBIDDEN"
        });
      }

      const {db}=await import(
        "../database/db.js"
      );

      const activeAdmin=await db.query(`
        SELECT id
        FROM staff_users
        WHERE id::text=$1
          AND UPPER(role::text)='ADMIN'
          AND active=TRUE
      `,[String(staff.id)]);

      if(activeAdmin.rows.length!==1){

        return res.status(403).json({
          ok:false,error:"FORBIDDEN"
        });

      }

      if(
        process.env.ALO_NOW_TIP_RECONCILIATION_READY
          !=="true"
      ){

        return res.status(503).json({
          ok:false,
          error:"TIP_RECONCILIATION_DISABLED"
        });

      }

      const limit=req.body?.limit??10;

      if(
        typeof limit!=="number" ||
        !Number.isSafeInteger(limit) ||
        limit<1 ||
        limit>25
      ){

        return res.status(400).json({
          ok:false,
          error:"INVALID_TIP_AUDIT_LIMIT"
        });

      }

      const {
        auditKnownTipsV4836
      }=await import(
        "../modules/aloNow/aloNowTipAudit.v4836.js"
      );

      const report=
        await auditKnownTipsV4836(limit);

      return res.json(report);

    }catch(error){

      const message=error instanceof Error
        ?error.message
        :"UNKNOWN_ERROR";

      if(message==="TIP_AUDIT_ALREADY_RUNNING"){

        return res.status(409).json({
          ok:false,
          error:"TIP_AUDIT_ALREADY_RUNNING"
        });

      }

      return res.status(503).json({
        ok:false,
        error:"TIP_AUDIT_UNAVAILABLE"
      });

    }
  }
);



// ALO_NOW_V4836N4_ADMIN_PAYOUT

aloNowRouter.post(
  "/admin/tips/payouts/record",
  requireStaffAuth,
  async(req,res)=>{

    res.setHeader("Cache-Control","no-store");

    try{

      const staff=getStaffUser(res);

      if(
        String(staff.role??"").toUpperCase()
          !=="ADMIN"
      ){
        return res.status(403).json({
          ok:false,
          error:"ADMIN_REQUIRED"
        });
      }

      if(
        process.env.ALO_NOW_TIP_PAYOUT_RECORD_ENABLED
          !=="true"
      ){
        return res.status(503).json({
          ok:false,
          error:"TIP_PAYOUT_DISABLED"
        });
      }

      const {recordTipPayoutV4836}=await import(
        "../modules/aloNow/aloNowTipPayoutRecord.v4836.js"
      );

      const result=await recordTipPayoutV4836(
        String(staff.id),
        req.body
      );

      return res.json(result);

    }catch(error){

      const message=error instanceof Error
        ?error.message
        :"UNKNOWN_ERROR";

      if(message==="ADMIN_REQUIRED"){
        return res.status(403).json({
          ok:false,error:message
        });
      }

      if(
        message.startsWith("INVALID_") ||
        message==="TRANSFER_CONFIRMATION_REQUIRED"
      ){
        return res.status(400).json({
          ok:false,error:message
        });
      }

      if(message==="DRIVER_NOT_FOUND"){
        return res.status(404).json({
          ok:false,error:message
        });
      }

      if([
        "PAYOUT_REFERENCE_CONFLICT",
        "PAYOUT_REVIEW_REQUIRED",
        "PAYOUT_EXCEEDS_BALANCE"
      ].includes(message)){
        return res.status(409).json({
          ok:false,error:message
        });
      }

      return res.status(503).json({
        ok:false,
        error:"TIP_PAYOUT_RECORD_UNAVAILABLE"
      });

    }
  }
);

// ALO_NOW_V4836_TIP_READ_API

aloNowRouter.get(
  "/driver/tips",
  requireStaffAuth,
  async(req,res)=>{

    res.setHeader("Cache-Control","no-store");

    try{

      const staff=getStaffUser(res);

      const {readTipAccountV4836}=await import(
        "../modules/aloNow/aloNowTipFinance.v4836.js"
      );

      return res.json(
        await readTipAccountV4836(String(staff.id))
      );

    }catch(error){

      return res.status(503).json({
        ok:false,
        error:"DRIVER_TIP_ACCOUNT_UNAVAILABLE"
      });

    }
  }
);

aloNowRouter.get(
  "/admin/tips",
  requireStaffAuth,
  async(req,res)=>{

    res.setHeader("Cache-Control","no-store");

    try{

      const staff=getStaffUser(res);
      const {db}=await import("../database/db.js");

      const permission=await db.query(`
        SELECT id FROM staff_users
        WHERE id=$1
          AND active=true
          AND UPPER(role::text)='ADMIN'
      `,[staff.id]);

      if(permission.rows.length!==1){

        return res.status(403).json({
          ok:false,
          error:"ADMIN_REQUIRED"
        });

      }

      const {readTipAccountV4836}=await import(
        "../modules/aloNow/aloNowTipFinance.v4836.js"
      );

      return res.json(
        await readTipAccountV4836(null)
      );

    }catch(error){

      return res.status(503).json({
        ok:false,
        error:"ADMIN_TIP_ACCOUNT_UNAVAILABLE"
      });

    }
  }
);

// ALO_NOW_V4231_ADMIN_FEEDBACK

aloNowRouter.get(
  "/admin/feedback",
  requireStaffAuth,
  async(req,res)=>{

    res.setHeader("Cache-Control","no-store");

    try{

      const staff=getStaffUser(res);

      const {db}=await import("../database/db.js");

      const permission=await db.query(`
        SELECT id
        FROM staff_users
        WHERE id=$1
          AND active=true
          AND UPPER(role::text)='ADMIN'
      `,[staff.id]);

      if(permission.rows.length!==1){
        return res.status(403).json({
          ok:false,
          error:"ADMIN_REQUIRED"
        });
      }

      const summary=await db.query(`
        SELECT
          count(*)::int AS total,
          count(rating)::int AS driver_count,
          count(service_rating)::int AS service_count,
          round(avg(rating),2) AS driver_average,
          round(avg(service_rating),2) AS service_average
        FROM alo_now_driver_feedback
        WHERE created_at>=
          NOW()-INTERVAL '30 days'
      `);

      const drivers=await db.query(`
        SELECT
          driver_user_id,
          count(rating)::int AS reviews,
          round(avg(rating),2) AS average
        FROM alo_now_driver_feedback
        WHERE rating IS NOT NULL
          AND created_at>=
            NOW()-INTERVAL '30 days'
        GROUP BY driver_user_id
        ORDER BY reviews DESC
      `);

      const reviews=await db.query(`
        SELECT
          d.shopify_order_name,
          d.fulfillment_workspace,
          f.driver_user_id,
          f.rating,
          f.service_rating,
          f.comment,
          f.created_at,
          f.updated_at,
          CASE
            WHEN t.payment_status IN (
              'PAID','PARTIALLY_REFUNDED','REFUNDED'
            )
            AND t.paid_at IS NOT NULL
            AND t.capture_reference IS NOT NULL
            THEN t.amount_rappen-t.refunded_rappen
            ELSE NULL
          END AS tip_rappen,
          t.payment_status AS tip_payment_status
        FROM alo_now_driver_feedback f
        JOIN alo_now_deliveries d
          ON d.id=f.delivery_id
        LEFT JOIN alo_now_tip_payments_v4836 t
          ON t.delivery_id=f.delivery_id
          AND t.request_id=f.request_id
          AND t.original_order_id=f.shopify_order_id
          AND t.driver_user_id=f.driver_user_id
          AND t.workspace=d.fulfillment_workspace
        ORDER BY f.updated_at DESC
        LIMIT 100
      `);

      return res.json({
        ok:true,
        periodDays:30,
        summary:summary.rows[0],
        drivers:drivers.rows,
        reviews:reviews.rows
      });

    }catch(error){

      console.error(
        "ALO_NOW_ADMIN_FEEDBACK_ERROR",
        error instanceof Error
          ? error.name:"UNKNOWN"
      );

      return res.status(503).json({
        ok:false,
        error:"ADMIN_FEEDBACK_UNAVAILABLE"
      });

    }
  }
);

// ALO_NOW_V4195_FINAL_BACKEND

aloNowRouter.post(
  "/order-requests/:id/driver-location",
  async(req,res)=>{

    res.setHeader("Cache-Control","no-store");
    res.setHeader("Pragma","no-cache");

    const id=String(req.params.id??"");
    const token=req.body?.statusToken;

    if(
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
      typeof token!=="string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(token)
    ){
      return res.status(400).json({
        ok:false,
        available:false,
        error:"INVALID_STATUS_REQUEST"
      });
    }

    if(
      process.env.ALO_NOW_REQUESTS_ENABLED!=="true" ||
      process.env.ALO_NOW_CUSTOMER_GPS_ENABLED!=="true"
    ){
      return res.status(503).json({
        ok:false,
        available:false
      });
    }

    try{

      const {createHash}=await import("node:crypto");

      const {db}=await import(
        "../database/db.js"
      );

      const {readAloNowCustomerGps}=await import(
        "../modules/aloNow/aloNowCustomerGps.js"
      );

      const digest=createHash("sha256")
        .update(token)
        .digest("hex");

      const result=await db.query<{
        shopify_order_id:string
      }>(`
        SELECT p.shopify_order_id
        FROM alo_now_order_requests r
        JOIN alo_now_payment_states p
          ON p.request_id=r.id
        JOIN alo_now_deliveries d
          ON d.shopify_order_id=p.shopify_order_id
        WHERE r.id=$1::uuid
          AND r.customer_status_token_hash=$2
          AND r.archived_at IS NULL
          AND p.phase='PAYMENT_CONFIRMED'
          AND p.payment_method='ONLINE'
          AND d.delivery_status='ON_THE_WAY'
        LIMIT 2
      `,[id,digest]);

      if(result.rows.length!==1){
        return res.status(404).json({
          ok:false,
          available:false
        });
      }

      const gps=await readAloNowCustomerGps(
        id,
        result.rows[0].shopify_order_id
      );

      if(!gps){
        return res.json({
          ok:true,
          available:false
        });
      }

      return res.json({
        ok:true,
        available:true,
        latitude:gps.latitude,
        longitude:gps.longitude,
        accuracyMeters:gps.accuracyMeters,
        updatedAt:gps.updatedAt
      });

    }catch(error){

      console.warn(
        "ALO_NOW_CUSTOMER_LOCATION_FAILED",
        error instanceof Error
          ? error.name
          : "UNKNOWN"
      );

      return res.status(503).json({
        ok:false,
        available:false
      });

    }
  }
);

// ALO_V2702_CUSTOMER_REQUEST_STATUS
// Exact opaque customer token, no customer address or items in response.
aloNowRouter.post('/order-requests/:id/status', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  if (process.env.ALO_NOW_REQUESTS_ENABLED !== 'true') {
    return res.status(503).json({ ok: false, error: 'ALO_NOW_REQUESTS_NOT_ENABLED' });
  }
  const id = String(req.params.id ?? '');
  const token = req.body?.statusToken;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ||
    typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)
  ) {
    return res.status(400).json({ ok: false, error: 'INVALID_STATUS_REQUEST' });
  }
  try {
    const { createHash } = await import('node:crypto');
    const { db } = await import('../database/db.js');
    const digest = createHash('sha256').update(token).digest('hex');
    const result = await db.query<{
      status: string;
      quote_status: string;
        reservation_expires_at: Date | null;
      payment_phase: string | null;
    }>(`
      SELECT r.status, r.quote_status, r.reservation_expires_at,
             p.phase AS payment_phase
      FROM alo_now_order_requests r
      LEFT JOIN alo_now_payment_states p ON p.request_id = r.id
      WHERE r.id = $1 AND r.customer_status_token_hash = $2
          AND r.archived_at IS NULL
      LIMIT 1
    `, [id, digest]);
    const row = result.rows[0];
    if (!row) return res.status(404).json({ ok: false, error: 'REQUEST_NOT_FOUND' });
    const currentStatus = String(row.status);
    const expiryMs = row.reservation_expires_at ? new Date(row.reservation_expires_at).getTime() : null;
    const expiredHold = currentStatus === 'DRIVER_ACCEPTED' &&
      expiryMs !== null && expiryMs <= Date.now() &&
      !['PAYMENT_CONFIRMED','CASH_CONFIRMED'].includes(String(row.payment_phase ?? ''));
    const status = expiredHold ? 'EXPIRED' : currentStatus;
    // ALO_NOW_V2850_CUSTOMER_MANUAL_OFFER
    // Only available after V2848 database migration.
    // No checkout or payment authorization.
    let manualOffer: null | {
      id: string;
      version: number;
      status: string;
      currency: "CHF";
      subtotalCHF: string;
      deliveryFeeCHF: string;
      extraFeeCHF: string;
      extraReason: string | null;
      totalCHF: string;
      expiresAt: string;
      canAccept: boolean;
    } = null;

    if (process.env.ALO_NOW_MANUAL_OFFERS_ENABLED === "true") {
      const offerResult = await db.query<{
        id: string;
        version: number;
        status: string;
        subtotal_chf: string;
        delivery_fee_chf: string;
        extra_fee_chf: string;
        extra_reason: string | null;
        total_chf: string;
        expires_at: Date;
      }>(`
        SELECT o.id::text, o.version, o.status,
               o.subtotal_chf::text,
               o.delivery_fee_chf::text,
               o.extra_fee_chf::text,
               o.extra_reason,
               o.total_chf::text,
               o.expires_at
        FROM alo_now_manual_offers o
        INNER JOIN alo_now_order_requests r
          ON r.id = o.request_id
        WHERE o.request_id = $1
          AND r.customer_status_token_hash = $2
          AND o.status IN ('OFFERED', 'ACCEPTED', 'DECLINED')
        ORDER BY o.version DESC
        LIMIT 1
      `, [id, digest]);

      const offer = offerResult.rows[0];

      if (offer) {
        const expiresAt = new Date(offer.expires_at);
        const stillValid = expiresAt.getTime() > Date.now();

        manualOffer = {
          id: offer.id,
          version: Number(offer.version),
          status:
            offer.status === "OFFERED" && !stillValid
              ? "EXPIRED"
              : offer.status,
          currency: "CHF",
          subtotalCHF: Number(offer.subtotal_chf).toFixed(2),
          deliveryFeeCHF: Number(offer.delivery_fee_chf).toFixed(2),
          extraFeeCHF: Number(offer.extra_fee_chf).toFixed(2),
          extraReason: offer.extra_reason,
          totalCHF: Number(offer.total_chf).toFixed(2),
          expiresAt: expiresAt.toISOString(),
          canAccept:
            offer.status === "OFFERED" &&
            stillValid &&
            ["PENDING_REVIEW", "CONTACTED"].includes(status) &&
              row.quote_status === "MANUAL_APPROVAL"
        };
      }
    }


    // V3583_CUSTOMER_CHECKOUT_READY
    // Read-only. No Shopify call or payment creation.
    let checkoutReadyV3583 = false;

    if (
      process.env.ALO_NOW_CUSTOMER_CHECKOUT_LINK_ENABLED === "true" &&
      ["DRIVER_ACCEPTED", "PENDING_REVIEW", "CONTACTED"]
        .includes(status)
    ) {
      const readinessV3583 = await db.query<{
        ready: boolean;
      }>(`
        SELECT EXISTS (
          SELECT 1
          FROM public.alo_now_order_requests r
          JOIN public.alo_now_payment_states p
            ON p.request_id = r.id
          JOIN LATERAL (
            SELECT
              a.status,
              a.invoice_url,
              a.expected_total_chf
            FROM public.alo_now_checkout_attempts a
            WHERE a.request_id = r.id
            ORDER BY a.created_at DESC,
                     a.checkout_reference DESC
            LIMIT 1
          ) a ON TRUE
          WHERE r.id = $1
            AND r.customer_status_token_hash = $2
            AND r.workspace = 'AARAU'
            AND (
              (
                r.status = 'DRIVER_ACCEPTED'
                AND r.driver_user_id IS NOT NULL
                AND r.reservation_expires_at > NOW()
              )
              OR (
                r.status IN ('PENDING_REVIEW', 'CONTACTED')
                AND r.driver_user_id IS NULL
                AND EXISTS (
                  SELECT 1
                  FROM public.alo_now_merchant_acceptances mi
                  WHERE mi.request_id = r.id
                    AND mi.fulfillment_method = 'INTERNAL_DELIVERY'
                    AND mi.assigned_driver_id IS NULL
                    AND btrim(mi.accepted_by) <> ''
                    AND mi.capacity_confirmed_at <= NOW()
                    AND mi.capacity_confirmed_until > NOW()
                )
              )
            )
            AND NOT EXISTS (
              SELECT 1
              FROM public.alo_now_merchant_acceptances m
              WHERE m.request_id = r.id
                AND m.capacity_confirmed_until <= NOW()
            )
            AND p.phase = 'AWAITING_PAYMENT'
            AND p.payment_method = 'ONLINE'
            AND a.status = 'READY'
            AND a.invoice_url IS NOT NULL
            AND length(a.invoice_url) > 8
            AND a.expected_total_chf::numeric = (
              CASE
                WHEN r.quote_status = 'STANDARD'
                  AND r.verified_at IS NOT NULL
                  AND r.verified_subtotal_chf > 0
                  AND r.quoted_delivery_fee_chf = 12.90
                THEN
                  r.verified_subtotal_chf +
                  r.quoted_delivery_fee_chf

                WHEN r.quote_status = 'MANUAL_APPROVAL'
                  AND r.verified_at IS NOT NULL
                THEN (
                  SELECT mo.total_chf
                  FROM public.alo_now_manual_offers mo
                  WHERE mo.request_id = r.id
                    AND mo.version = (
                      SELECT MAX(newest.version)
                      FROM public.alo_now_manual_offers newest
                      WHERE newest.request_id = r.id
                    )
                    AND mo.status = 'ACCEPTED'
                    AND mo.subtotal_chf =
                        r.verified_subtotal_chf
                    AND mo.delivery_fee_chf >= 12.90
                    AND mo.extra_fee_chf >= 0
                    AND mo.total_chf =
                        mo.subtotal_chf +
                        mo.delivery_fee_chf +
                        mo.extra_fee_chf
                  LIMIT 1
                )
                ELSE NULL
              END
            )
        ) AS ready
      `, [id, digest]);

      checkoutReadyV3583 =
        readinessV3583.rows[0]?.ready === true;
    }

    // V3730_CUSTOMER_FULFILLMENT_STATUS
    // Only a token-authorized, verified online-paid Shopify order
    // may expose its packing and delivery progress.
    // Never expose the Shopify order ID or internal staff IDs.
    let customerFulfillmentV3730: null | {
      shopifyOrderId: string;
      packStatus: string | null;
      deliveryStatus: string | null;
      packingProgress: {
        expected: number;
        packed: number;
        percent: number;
      } | null;
    } = null;

    if (row.payment_phase === 'PAYMENT_CONFIRMED') {
      const fulfillmentV3730 = await db.query<{
        shopify_order_id: string;
        pack_status: string | null;
        delivery_status: string | null;
        expected: number;
        packed: number;
      }>(`
        SELECT
          p.shopify_order_id,
          f.pack_status,
          d.delivery_status,
          COALESCE(items.expected, 0)::int AS expected,
          COALESCE(items.packed, 0)::int AS packed
        FROM public.alo_now_order_requests r
        JOIN public.alo_now_payment_states p
          ON p.request_id = r.id
        LEFT JOIN public.order_fulfillment_workflow f
          ON f.shopify_order_id = p.shopify_order_id
        LEFT JOIN public.alo_now_deliveries d
          ON d.shopify_order_id = p.shopify_order_id
        LEFT JOIN LATERAL (
          SELECT
            COALESCE(SUM(expected_quantity), 0) AS expected,
            COALESCE(SUM(packed_quantity), 0) AS packed
          FROM public.order_pack_items
          WHERE shopify_order_id = p.shopify_order_id
        ) items ON TRUE
        WHERE r.id = $1::uuid
          AND r.customer_status_token_hash = $2
          AND r.archived_at IS NULL
          AND p.phase = 'PAYMENT_CONFIRMED'
          AND p.payment_method = 'ONLINE'
          AND p.shopify_order_id IS NOT NULL
        LIMIT 1
      `, [id, digest]);

      const fulfillmentRow = fulfillmentV3730.rows[0];

      if (fulfillmentRow) {
        const expected = Math.max(
          0, Number(fulfillmentRow.expected) || 0
        );
        const packed = Math.max(
          0, Number(fulfillmentRow.packed) || 0
        );

        customerFulfillmentV3730 = {
          shopifyOrderId: fulfillmentRow.shopify_order_id,
          packStatus: fulfillmentRow.pack_status,
          deliveryStatus: fulfillmentRow.delivery_status,
          packingProgress: expected > 0 ? {
            expected,
            packed: Math.min(expected, packed),
            percent: Math.min(
              100, Math.round(100 * packed / expected)
            )
          } : null
        };
      }
    }


    // ALO_NOW_V4184_CUSTOMER_GPS_BRIDGE

    let gpsV4190:
      import("../modules/aloNow/aloNowCustomerGps.js")
        .CustomerGpsPosition | null=null;

    if(
      customerFulfillmentV3730?.deliveryStatus
        ==="ON_THE_WAY"
    ){

      try{

        const {readAloNowCustomerGps}=await import(
          "../modules/aloNow/aloNowCustomerGps.js"
        );

        gpsV4190=await readAloNowCustomerGps(
          id,
          customerFulfillmentV3730.shopifyOrderId
        );

      }catch(error){

        console.warn(
          "CUSTOMER_GPS_UNAVAILABLE",
          error instanceof Error
            ? error.name
            : "UNKNOWN"
        );

      }
    }

    const message = status === 'DRIVER_OFFERED' ? 'Wir suchen einen verfügbaren Fahrer.' :
      status === 'DRIVER_ACCEPTED' ? 'Ein Fahrer hat deine Anfrage vorläufig angenommen. Noch keine Bestellung oder Zahlung.' :
      status === 'EXPIRED' ? 'Die Fahrerreservierung ist abgelaufen. Bitte beim Team nachfragen.' :
      status === 'PENDING_REVIEW' ? 'Die Lieferanfrage wird geprüft.' :
      status === 'REJECTED' ? 'Diese Lieferanfrage wurde abgelehnt.' :
      'Der Status deiner Lieferanfrage wurde aktualisiert.';
    return res.status(200).json({
      ok: true, requestId: id, status,
      manualOffer,
      paymentConfirmed: customerFulfillmentV3730 !== null,
      gpsAvailable: gpsV4190!==null,
      gps: gpsV4190,
      paymentPhase: customerFulfillmentV3730
        ? 'PAYMENT_CONFIRMED'
        : row.payment_phase === 'AWAITING_PAYMENT'
          ? 'AWAITING_PAYMENT'
          : null,
      packStatus: customerFulfillmentV3730?.packStatus ?? null,
      packingProgress:
        customerFulfillmentV3730?.packingProgress ?? null,
      deliveryStatus:
        customerFulfillmentV3730?.deliveryStatus ?? null,
      customerStage:
        customerFulfillmentV3730 !== null
          ? 'PAYMENT_RECEIVED'
          : status === 'EXPIRED'
            ? 'RESERVATION_EXPIRED'
            : checkoutReadyV3583
              ? 'WAITING_FOR_CHECKOUT'
              : row.payment_phase === 'AWAITING_PAYMENT'
                ? 'PAYMENT_REVIEW'
                : status === 'DRIVER_ACCEPTED'
                  ? 'DRIVER_FOUND'
                  : undefined,
      message, checkoutAllowed: checkoutReadyV3583,
      reservationExpiresAt: expiryMs === null ? null : new Date(expiryMs).toISOString()
    });
  } catch (error) {
    console.error('ALO NOW CUSTOMER STATUS FAILED', error instanceof Error ? error.name : 'UNKNOWN');
    return res.status(503).json({ ok: false, error: 'REQUEST_STATUS_UNAVAILABLE' });
  }
});


// V3557_MANUAL_DRIVER_PREACCEPT
// Manual offer must already be accepted and price-verified.
// Driver acceptance is temporary; no Shopify order or charge.

aloNowRouter.patch(
  "/admin/order-requests/:id/offer-drivers",
  requireStaffAuth,
  async (req, res) => {

    // V3563_GUARDED_DRIVER_RELEASE
    if (process.env.ALO_NOW_MANUAL_DRIVER_DISPATCH_ENABLED !== "true") {
      return res.status(503).json({
        ok: false,
        error: "MANUAL_DRIVER_DISPATCH_NOT_ENABLED"
      });
    }

    const staff = getStaffUser(res);
    if (!["ADMIN", "MANAGER"].includes(String(staff.role))) {
      return res.status(403).json({ok:false,error:"FORBIDDEN"});
    }
    if (process.env.ALO_NOW_REQUESTS_ENABLED !== "true") {
      return res.status(503).json({ok:false,error:"REQUESTS_DISABLED"});
    }
    const id = String(req.params.id ?? "");
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
      return res.status(400).json({ok:false,error:"INVALID_REQUEST_ID"});
    }

    const {db} = await import("../database/db.js");
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const rows = await client.query<{
        id:string; workspace:string; status:string;
        quote_status:string; verified_at:Date|null;
        verified_subtotal_chf:string; driver_user_id:string|null;
      }>(`
        SELECT id,workspace,status,quote_status,verified_at,
               verified_subtotal_chf,driver_user_id
        FROM alo_now_order_requests WHERE id=$1 FOR UPDATE
      `,[id]);

      const request = rows.rows[0];
      if (!request) {
        await client.query("ROLLBACK");
        return res.status(404).json({ok:false,error:"REQUEST_NOT_FOUND"});
      }

      const identity = staff as typeof staff & {
        allowedWorkspaces?:string[];
      };
      if (String(staff.role) !== "ADMIN" &&
          !identity.allowedWorkspaces?.includes(request.workspace)) {
        await client.query("ROLLBACK");
        return res.status(403).json({ok:false,error:"WORKSPACE_FORBIDDEN"});
      }

      if (!["PENDING_REVIEW","CONTACTED"].includes(request.status) ||
          request.quote_status !== "MANUAL_APPROVAL" ||
          !request.verified_at || request.driver_user_id !== null) {
        await client.query("ROLLBACK");
        return res.status(409).json({ok:false,error:"REQUEST_NOT_ELIGIBLE"});
      }

      const offer = await client.query<{id:string}>(`
        SELECT o.id FROM alo_now_manual_offers o
        WHERE o.request_id=$1
          AND o.version=(
            SELECT MAX(v.version) FROM alo_now_manual_offers v
            WHERE v.request_id=$1
          )
          AND o.status='ACCEPTED'
          AND o.subtotal_chf=$2::numeric
          AND o.delivery_fee_chf>=12.90
          AND o.extra_fee_chf>=0
          AND o.total_chf=o.subtotal_chf+
              o.delivery_fee_chf+o.extra_fee_chf
        LIMIT 1
      `,[id,request.verified_subtotal_chf]);

      if (!offer.rows[0]) {
        await client.query("ROLLBACK");
        return res.status(409).json({ok:false,error:"NO_VERIFIED_ACCEPTED_OFFER"});
      }

      const conflict = await client.query<{n:boolean}>(`
        SELECT EXISTS (
          SELECT 1 FROM alo_now_merchant_acceptances
          WHERE request_id=$1
            AND fulfillment_method='INTERNAL_DELIVERY'
            AND capacity_confirmed_until>NOW()
        ) AS n
      `,[id]);

      if (conflict.rows[0]?.n) {
        await client.query("ROLLBACK");
        return res.status(409).json({ok:false,error:"INTERNAL_DELIVERY_ACTIVE"});
      }

      const updated = await client.query(`
        UPDATE alo_now_order_requests
        SET status='DRIVER_OFFERED',
            offered_at=NOW(),updated_at=NOW()
        WHERE id=$1 AND status IN ('PENDING_REVIEW','CONTACTED')
        RETURNING id,status,workspace,offered_at
      `,[id]);

      await client.query("COMMIT");
      // V3562_DRIVER_PUSH
      // The DB transition is committed before external push delivery.
      // Push errors never roll back an already released request.
      try {
        const {sendAloNowDriverOfferPushV3562} =
          await import(
            "../modules/aloNow/aloNowDriverOfferPush.v3562.js"
          );
        const push = await sendAloNowDriverOfferPushV3562(
          id,
          request.workspace
        );
        console.info("ALO_NOW_DRIVER_PUSH_RESULT", {
          recipients: push.recipients,
          accepted: push.accepted,
          errors: push.errors
        });
      } catch (_pushError) {
        console.error("ALO_NOW_DRIVER_PUSH_FAILED");
      }

      return res.json({
        ok:true,request:updated.rows[0],checkoutAllowed:false
      });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      console.error("V3557 DRIVER RELEASE FAILED");
      return res.status(503).json({ok:false,error:"DRIVER_RELEASE_UNAVAILABLE"});
    } finally {
      client.release();
    }
  }
);


// V3644B_ACCEPTED_TOUR
// Read-only list of internally accepted requests.
// Never confirms payment or creates a Shopify order.
aloNowRouter.get(
  "/driver/accepted-tour-requests",
  requireStaffAuth,
  async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");

    if (process.env.ALO_NOW_REQUESTS_ENABLED !== "true") {
      return res.status(503).json({
        ok: false, error: "REQUESTS_DISABLED"
      });
    }

    const staff = getStaffUser(res);

    try {
      const {db} = await import("../database/db.js");

      const result = await db.query(`
        SELECT
          r.id,
          r.workspace,
          r.status,
          r.quote_status,
          r.road_distance_km,
          r.delivery_address,
          r.items,
          r.created_at,
          jsonb_array_length(r.items) AS line_count,
          r.verified_subtotal_chf,
          r.quoted_delivery_fee_chf,
          p.phase AS payment_phase,
          c.status AS checkout_status,
          c.expected_total_chf,
          o.total_chf AS agreed_total_chf,
          p.shopify_order_id,

          CASE
            WHEN p.phase = 'PAYMENT_CONFIRMED'
              AND p.payment_method = 'ONLINE'
              AND p.shopify_order_id ~
                  '^gid://shopify/Order/[1-9][0-9]*$'

              AND EXISTS (

                SELECT 1

                FROM public.alo_now_deliveries d

                JOIN public.order_fulfillment_workflow fw
                  ON fw.shopify_order_id =
                     d.shopify_order_id

                WHERE d.shopify_order_id =
                      p.shopify_order_id

                  AND d.assigned_driver_user_id::text =
                      $1::text

                  AND d.fulfillment_workspace =
                      r.workspace

                  AND d.delivery_status IN (
                    'DRIVER_ASSIGNED',
                    'READY_FOR_PICKUP',
                    'PICKED_UP',
                    'ON_THE_WAY'
                  )

              )

            THEN TRUE
            ELSE FALSE

          END AS verified_paid,
          (m.capacity_confirmed_until > NOW())
            AS reservation_active
        FROM public.alo_now_order_requests r
        JOIN public.alo_now_merchant_acceptances m
          ON m.request_id = r.id
        LEFT JOIN public.alo_now_payment_states p
          ON p.request_id = r.id
        LEFT JOIN LATERAL (
          SELECT status, expected_total_chf
          FROM public.alo_now_checkout_attempts ca
          WHERE ca.request_id = r.id
          ORDER BY ca.created_at DESC
          LIMIT 1
        ) c ON TRUE
        LEFT JOIN LATERAL (
          SELECT total_chf
          FROM public.alo_now_manual_offers mo
          WHERE mo.request_id = r.id
          ORDER BY mo.version DESC
          LIMIT 1
        ) o ON TRUE
        WHERE r.workspace = 'AARAU'
          AND r.archived_at IS NULL
          -- ALO_NOW_V4288_ACCEPTED_DRIVER_TOUR

          AND (

            (
              r.status = 'CONTACTED'
              AND m.fulfillment_method = 'INTERNAL_DELIVERY'
              AND m.accepted_by = $1
              AND p.phase = 'AWAITING_PAYMENT'
            )

            OR

            (
              r.status = 'DRIVER_ACCEPTED'
              AND r.driver_user_id::text = $1::text
              AND m.fulfillment_method = 'ASSIGNED_DRIVER'
              AND m.assigned_driver_id::text = $1::text

              AND p.phase IN (
                'AWAITING_PAYMENT',
                'PAYMENT_CONFIRMED'
              )
            )

          )


          -- ALO_NOW_V4288_COMPLETED_TOUR_FILTER
          AND NOT EXISTS (
            SELECT 1

            FROM public.alo_now_deliveries finished

            JOIN public.order_fulfillment_workflow fw
              ON fw.shopify_order_id =
                 finished.shopify_order_id

            WHERE finished.shopify_order_id =
                  p.shopify_order_id

              AND p.phase = 'PAYMENT_CONFIRMED'
              AND p.payment_method = 'ONLINE'

              AND finished.delivery_status = 'DELIVERED'
              AND finished.delivered_at IS NOT NULL

              AND finished.fulfillment_workspace =
                  r.workspace

              AND finished.assigned_driver_user_id::text =
                  r.driver_user_id::text

              AND fw.pack_status = 'COMPLETED'
          )

        ORDER BY r.created_at DESC
        LIMIT 30
      `, [String(staff.id)]);

      return res.json({
        ok: true,
        offers: result.rows
      });
    } catch (error) {
      console.error(
        "V3644B ACCEPTED TOUR READ FAILED",
        error instanceof Error ? error.name : "UNKNOWN"
      );
      return res.status(503).json({
        ok: false,
        error: "ACCEPTED_TOUR_UNAVAILABLE"
      });
    }
  }
);

aloNowRouter.get(
  "/driver/order-request-offers",
  requireStaffAuth,
  async (_req,res) => {

    // V3905_STANDARD_DRIVER: standard queue works independently of manual dispatch.

    if (process.env.ALO_NOW_REQUESTS_ENABLED !== "true") {
      return res.status(503).json({ok:false,error:"REQUESTS_DISABLED"});
    }
    const staff=getStaffUser(res);
    try {
      const {db}=await import("../database/db.js");
      const result=await db.query(`
        SELECT r.id,r.workspace,r.road_distance_km,
               r.created_at,
               jsonb_array_length(r.items) AS line_count,
               r.items,
               r.delivery_address,
               r.verified_subtotal_chf,
               r.quoted_delivery_fee_chf,
               jsonb_build_object(
                 'firstName', COALESCE(
                   r.delivery_contact->>'firstName',
                   r.delivery_contact->>'first_name'
                 ),
                 'lastName', COALESCE(
                   r.delivery_contact->>'lastName',
                   r.delivery_contact->>'last_name'
                 )
               ) AS delivery_contact,
               r.status,
               r.quote_status,
               r.reservation_expires_at
        FROM alo_now_order_requests r
        JOIN alo_driver_profiles d ON d.staff_user_id=$1
        WHERE (
          (r.status='DRIVER_OFFERED' AND r.quote_status='MANUAL_APPROVAL' AND $2::boolean)
          OR (r.status='PENDING_REVIEW' AND r.quote_status='STANDARD'
              AND r.quoted_delivery_fee_chf = 12.90
              AND r.archived_at IS NULL AND r.driver_user_id IS NULL)
        )
          AND r.archived_at IS NULL
          AND r.driver_user_id IS NULL
          AND d.approved=TRUE
          AND d.availability_status='ONLINE'
          AND d.last_seen_at>NOW()-INTERVAL '3 minutes'
          AND (d.home_workspace='ONLINE' OR d.home_workspace=r.workspace)
          AND r.verified_at IS NOT NULL
          AND (
            (r.quote_status='STANDARD'
             AND r.verified_subtotal_chf > 0
             AND r.delivery_contact IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM public.alo_now_merchant_acceptances m WHERE m.request_id=r.id)
             AND NOT EXISTS (SELECT 1 FROM public.alo_now_checkout_attempts c WHERE c.request_id=r.id)
             AND NOT EXISTS (SELECT 1 FROM public.alo_now_payment_states p
                             WHERE p.request_id=r.id AND
                             (p.payment_method IS NOT NULL OR p.phase NOT IN ('AWAITING_DRIVER','DRIVER_ACCEPTED'))))
            OR
            (r.quote_status='MANUAL_APPROVAL'
          AND EXISTS (
            SELECT 1 FROM alo_now_manual_offers o
            WHERE o.request_id=r.id
              AND o.version=(
                SELECT MAX(v.version) FROM alo_now_manual_offers v
                WHERE v.request_id=r.id
              )
              AND o.status='ACCEPTED'
              AND o.subtotal_chf=r.verified_subtotal_chf
              AND o.delivery_fee_chf>=12.90
              AND o.extra_fee_chf>=0
              AND o.total_chf=o.subtotal_chf+
                  o.delivery_fee_chf+o.extra_fee_chf
          ))
          )
        ORDER BY r.created_at ASC LIMIT 30
      `,[staff.id,process.env.ALO_NOW_MANUAL_DRIVER_DISPATCH_ENABLED === "true"]);
      res.setHeader("Cache-Control","no-store");

      // ALO_NOW_V3980_OWN_REQUESTS
      // Only requests assigned to this authenticated driver.
      // Payment and checkout states come from the database.
      const ownV3980 = await db.query(`
        SELECT
          r.id,
          r.workspace,
          r.road_distance_km,
          r.created_at,
          jsonb_array_length(r.items) AS line_count,
          r.items,
          r.delivery_address,
          r.delivery_contact,
          r.verified_subtotal_chf,
          r.quoted_delivery_fee_chf,
          r.quote_status,
          r.status,
          r.driver_user_id,
          r.reservation_expires_at,
          (r.reservation_expires_at > NOW())
            AS reservation_active,
          p.phase AS payment_phase,
          p.shopify_order_id,
          c.status AS checkout_status,
          c.expected_total_chf,
          CASE
            WHEN p.phase = 'PAYMENT_CONFIRMED'
             AND p.payment_method = 'ONLINE'
             AND p.shopify_order_id ~
                 '^gid://shopify/Order/[1-9][0-9]*$'
             AND EXISTS (
               SELECT 1
               FROM public.alo_now_deliveries d
               JOIN public.order_fulfillment_workflow f
                 ON f.shopify_order_id = d.shopify_order_id
               WHERE d.shopify_order_id = p.shopify_order_id
                 AND d.assigned_driver_user_id::text = $1::text
                 AND d.delivery_status IN (
                   'DRIVER_ASSIGNED',
                   'READY_FOR_PICKUP',
                   'PICKED_UP',
                   'ON_THE_WAY'
                 )
             )
            THEN TRUE
            ELSE FALSE
          END AS verified_paid
        FROM public.alo_now_order_requests r

        LEFT JOIN public.alo_now_payment_states p
          ON p.request_id = r.id

        LEFT JOIN LATERAL (
          SELECT status, expected_total_chf
          FROM public.alo_now_checkout_attempts
          WHERE request_id = r.id
          ORDER BY created_at DESC,
                   checkout_reference DESC
          LIMIT 1
        ) c ON TRUE

        WHERE r.driver_user_id::text = $1::text
          AND r.archived_at IS NULL
          AND r.status = 'DRIVER_ACCEPTED'

          -- ALO_NOW_V4288_COMPLETED_TOUR_FILTER
          AND NOT EXISTS (
            SELECT 1

            FROM public.alo_now_deliveries finished

            JOIN public.order_fulfillment_workflow fw
              ON fw.shopify_order_id =
                 finished.shopify_order_id

            WHERE finished.shopify_order_id =
                  p.shopify_order_id

              AND p.phase = 'PAYMENT_CONFIRMED'
              AND p.payment_method = 'ONLINE'

              AND finished.delivery_status = 'DELIVERED'
              AND finished.delivered_at IS NOT NULL

              AND finished.fulfillment_workspace =
                  r.workspace

              AND finished.assigned_driver_user_id::text =
                  r.driver_user_id::text

              AND fw.pack_status = 'COMPLETED'
          )


        ORDER BY r.created_at DESC
        LIMIT 30
      `, [String(staff.id)]);

      const combinedV3980 = new Map();

      for (const row of result.rows) {
        combinedV3980.set(row.id, row);
      }

      for (const row of ownV3980.rows) {
        combinedV3980.set(row.id, row);
      }

      // ALO_V4820_OFFER_METRICS
      const {quoteDriverCommissionV1861}=
        await import(
          "../modules/aloNow/aloNowDriverTariff.v1861.js"
        );

      const toRappenV4820=(value:unknown):number|null=>{
        if(value===null||value===undefined)
          return null;

        const raw=String(value).trim();

        if(!/^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$/.test(raw))
          return null;

        const n=Math.round(Number(raw)*100);

        return Number.isSafeInteger(n)&&n>=0
          ?n:null;
      };

      const offersV4820=
        Array.from(combinedV3980.values())
          .map(row=>{

            const rawKm=row.road_distance_km;

            const km=rawKm===null||
              rawKm===undefined||
              String(rawKm).trim()===""
                ?null:Number(rawKm);

            let estimatedCommissionRappen:number|null=null;
            let quotedTotalRappen:number|null=null;

            if(row.quote_status==="STANDARD"){

              const subtotal=
                toRappenV4820(row.verified_subtotal_chf);

              const fee=
                toRappenV4820(row.quoted_delivery_fee_chf);

              if(
                subtotal!==null &&
                fee!==null &&
                Number.isSafeInteger(subtotal+fee)
              ){
                quotedTotalRappen=subtotal+fee;
              }

              if(
                km!==null &&
                Number.isFinite(km) &&
                km>0 &&
                Number.isSafeInteger(Math.round(km*1000))
              ){
                try{
                  estimatedCommissionRappen=
                    quoteDriverCommissionV1861(
                      Math.round(km*1000)
                    ).quotedCommissionRappen;
                }catch{
                  estimatedCommissionRappen=null;
                }
              }
            }

            return {
              ...row,
              quoted_total_rappen_v4820:
                quotedTotalRappen,

              estimated_commission_rappen_v4820:
                estimatedCommissionRappen
            };
          });

      return res.json({
        ok:true,
        offers:offersV4820,
        checkoutAllowed:false
      });
    } catch (error) {
      console.error("V3557 DRIVER LIST FAILED");
      return res.status(503).json({ok:false,error:"OFFERS_UNAVAILABLE"});
    }
  }
);

aloNowRouter.post(
  "/driver/order-request-offers/:id/accept",
  requireStaffAuth,
  async (req,res) => {

    // V3905_STANDARD_DRIVER: manual payment and dispatch flags stay separate.

    if (process.env.ALO_NOW_REQUESTS_ENABLED !== "true") {
      return res.status(503).json({ok:false,error:"REQUESTS_DISABLED"});
    }
    const id=String(req.params.id??"");
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
      return res.status(400).json({ok:false,error:"INVALID_REQUEST_ID"});
    }
    const staff=getStaffUser(res);
    const {db}=await import("../database/db.js");
    const client=await db.connect();
    try {
      await client.query("BEGIN");
      const driver=await client.query<{
        home_workspace:string;
        max_active_deliveries:number;
        transport_type:string;
      }>(`
        SELECT home_workspace,max_active_deliveries,transport_type
        FROM alo_driver_profiles
        WHERE staff_user_id=$1 AND approved=TRUE
          AND availability_status='ONLINE'
          AND last_seen_at>NOW()-INTERVAL '3 minutes'
        FOR UPDATE
      `,[staff.id]);

      const d=driver.rows[0];
      if (!d) {
        await client.query("ROLLBACK");
        return res.status(409).json({ok:false,error:"DRIVER_NOT_AVAILABLE"});
      }

      const vehicle=String(d.transport_type).toUpperCase();
      const limit=vehicle==="SCOOTER"?2:vehicle==="CAR"?4:0;
      const slots=Math.min(limit,Number(d.max_active_deliveries)||0);

      const capacity=await client.query<{n:number}>(`
        SELECT (
          (SELECT COUNT(*) FROM alo_now_order_requests
           WHERE driver_user_id=$1 AND status='DRIVER_ACCEPTED'
             AND reservation_expires_at>NOW())
          +
          (SELECT COUNT(*) FROM alo_now_deliveries
           WHERE assigned_driver_user_id::text=$1::text
             AND delivery_status IN
               ('DRIVER_ASSIGNED','READY_FOR_PICKUP','PICKED_UP','ON_THE_WAY'))
        )::integer AS n
      `,[staff.id]);

      if (slots<1 || Number(capacity.rows[0]?.n??0)>=slots) {
        await client.query("ROLLBACK");
        return res.status(409).json({ok:false,error:"DRIVER_CAPACITY_UNAVAILABLE"});
      }

      const updated=await client.query(`
        UPDATE alo_now_order_requests r
        SET status='DRIVER_ACCEPTED',driver_user_id=$2,
            driver_accepted_at=NOW(),
            reservation_expires_at=NOW()+INTERVAL '10 minutes',
            updated_at=NOW()
        WHERE r.id=$1
          AND r.archived_at IS NULL
          AND r.driver_user_id IS NULL
          AND r.verified_at IS NOT NULL
          AND r.delivery_contact IS NOT NULL
          AND (r.workspace=$3 OR $3='ONLINE')
          AND NOT EXISTS (SELECT 1 FROM public.alo_now_merchant_acceptances m WHERE m.request_id=r.id)
          AND NOT EXISTS (SELECT 1 FROM public.alo_now_checkout_attempts c WHERE c.request_id=r.id)
          AND (
            (r.status='PENDING_REVIEW' AND r.quote_status='STANDARD'
             AND r.quoted_delivery_fee_chf = 12.90
             AND r.verified_subtotal_chf > 0
             AND NOT EXISTS (SELECT 1 FROM public.alo_now_manual_offers o WHERE o.request_id=r.id)
             AND NOT EXISTS (SELECT 1 FROM public.alo_now_payment_states p
                             WHERE p.request_id=r.id AND
                             (p.payment_method IS NOT NULL OR p.phase NOT IN ('AWAITING_DRIVER','DRIVER_ACCEPTED'))))
            OR
            ($4::boolean AND r.status='DRIVER_OFFERED'
             AND r.quote_status='MANUAL_APPROVAL'
          AND EXISTS (
            SELECT 1 FROM alo_now_manual_offers o
            WHERE o.request_id=r.id
              AND o.version=(
                SELECT MAX(v.version) FROM alo_now_manual_offers v
                WHERE v.request_id=r.id
              )
              AND o.status='ACCEPTED'
              AND o.subtotal_chf=r.verified_subtotal_chf
              AND o.delivery_fee_chf>=12.90
              AND o.extra_fee_chf>=0
              AND o.total_chf=o.subtotal_chf+
                  o.delivery_fee_chf+o.extra_fee_chf
          ))
          )
        RETURNING id,status,workspace,reservation_expires_at,quote_status
      `,[id,staff.id,d.home_workspace,
          process.env.ALO_NOW_MANUAL_DRIVER_DISPATCH_ENABLED === "true"]);

      if (!updated.rows[0]) {
        await client.query("ROLLBACK");
        return res.status(409).json({ok:false,error:"ALREADY_TAKEN_OR_NOT_ELIGIBLE"});
      }


    // V3586_DRIVER_PAYMENT
    // Separater Feature-Schalter, standardmaessig deaktiviert.
    // Fuehrt keine Shopify-Aktion aus.
    // V3588_REQUIRE_PAYMENT_TRANSITION
    // Ohne Zahlungsuebergang keine erfolgreiche Fahrerannahme.
    // Ein Fehler rollt die bereits begonnene Transaktion zurueck.
    if (
      process.env.ALO_NOW_MANUAL_DRIVER_PAYMENT_ENABLED !== "true" &&
      updated.rows[0].quote_status === "MANUAL_APPROVAL"
    ) {
      throw new Error("MANUAL_DRIVER_PAYMENT_DISABLED");
    }

    if (updated.rows[0]) {
      const eligibilityV3586 = await client.query<{
        quote_status: string;
      }>(`
        SELECT r.quote_status
        FROM public.alo_now_order_requests r
        WHERE r.id = $1
          AND r.status = 'DRIVER_ACCEPTED'
          AND r.driver_user_id = $2
          AND r.reservation_expires_at > NOW()
        FOR UPDATE
      `, [id, String(staff.id)]);

      if (eligibilityV3586.rowCount !== 1) {
        throw new Error("DRIVER_RESERVATION_INVALID");
      }

      if (eligibilityV3586.rows[0].quote_status === 'MANUAL_APPROVAL') {
        const acceptedV3586 = await client.query(`
          SELECT 1
          FROM public.alo_now_order_requests r
          JOIN public.alo_now_manual_offers m
            ON m.request_id = r.id
          WHERE r.id = $1
            AND r.verified_at IS NOT NULL
            AND m.version = (
              SELECT MAX(version)
              FROM public.alo_now_manual_offers
              WHERE request_id = r.id
            )
            AND m.status = 'ACCEPTED'
            AND m.subtotal_chf = r.verified_subtotal_chf
            AND m.delivery_fee_chf >= 12.90
            AND m.extra_fee_chf >= 0
            AND m.total_chf =
              m.subtotal_chf + m.delivery_fee_chf + m.extra_fee_chf
          LIMIT 1
        `, [id]);

        if (acceptedV3586.rowCount !== 1) {
          throw new Error("LATEST_MANUAL_OFFER_INVALID");
        }

      } else if (eligibilityV3586.rows[0].quote_status === "STANDARD") {
        const standardV3905 = await client.query(`
          SELECT 1 FROM public.alo_now_order_requests r
          WHERE r.id=$1 AND r.status='DRIVER_ACCEPTED'
            AND r.driver_user_id=$2
            AND r.verified_at IS NOT NULL
            AND r.quote_status='STANDARD'
            AND r.quoted_delivery_fee_chf=12.90
            AND r.verified_subtotal_chf>0
            AND r.delivery_contact IS NOT NULL
            AND r.reservation_expires_at>NOW()
        `,[id,String(staff.id)]);
        if (standardV3905.rowCount !== 1) throw new Error("STANDARD_RESERVATION_INVALID");
      } else {
        throw new Error("QUOTE_TYPE_NOT_ELIGIBLE");
      }

      // Shared atomic merchant acceptance and payment transition.
      const merchantV3586 = await client.query(`
          INSERT INTO public.alo_now_merchant_acceptances (
            request_id, fulfillment_method, assigned_driver_id,
            accepted_by, capacity_confirmed_at,
            capacity_confirmed_until
          )
          VALUES (
            $1, 'ASSIGNED_DRIVER', $2, $2,
            NOW(), NOW() + INTERVAL '10 minutes'
          )
          ON CONFLICT (request_id) DO NOTHING
          RETURNING request_id
        `, [id, String(staff.id)]);

        if (merchantV3586.rowCount !== 1) {
          throw new Error("FULFILLMENT_ALREADY_CLAIMED");
        }

        const { randomUUID } = await import("node:crypto");

        const paymentV3586 = await client.query(`
          INSERT INTO public.alo_now_payment_states (
            id, request_id, phase, payment_method
          )
          VALUES ($1, $2, 'AWAITING_PAYMENT', 'ONLINE')
          ON CONFLICT (request_id) DO UPDATE
            SET phase = 'AWAITING_PAYMENT',
                payment_method = 'ONLINE',
                version = alo_now_payment_states.version + 1,
                updated_at = NOW()
          WHERE alo_now_payment_states.phase
                IN ('AWAITING_DRIVER', 'DRIVER_ACCEPTED')
            AND alo_now_payment_states.payment_method IS NULL
          RETURNING request_id
        `, [randomUUID(), id]);

        if (paymentV3586.rowCount !== 1) {
          throw new Error("PAYMENT_STATE_CONFLICT");
        }
    }
      await client.query("COMMIT");
      const checkoutV3590 =
        await prepareCheckoutAfterClaimV3590(id);
      return res.json({
        ok:true,
        request:updated.rows[0],
        checkoutAllowed:false,
        checkoutPrepared:checkoutV3590.prepared
      });
    } catch (error) {
      await client.query("ROLLBACK").catch(()=>undefined);
      console.error("V3557 DRIVER ACCEPT FAILED");
      return res.status(503).json({ok:false,error:"DRIVER_ACCEPT_UNAVAILABLE"});
    } finally {
      client.release();
    }
  }
);


// V3558_APPROVED_DRIVER_HEARTBEAT
// Only refresh an already approved and online driver.
// Never changes availability, approval, payment or assignment.
aloNowRouter.post(
  "/driver/heartbeat",
  requireStaffAuth,
  async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");

    if (process.env.ALO_NOW_REQUESTS_ENABLED !== "true") {
      return res.status(503).json({
        ok: false,
        error: "ALO_NOW_REQUESTS_NOT_ENABLED"
      });
    }

    const staff = getStaffUser(res);

    try {
      const { db } = await import("../database/db.js");

      const result = await db.query<{last_seen_at: Date}>(`
        UPDATE alo_driver_profiles
        SET last_seen_at = NOW()
        WHERE staff_user_id = $1
          AND approved = TRUE
          AND availability_status = 'ONLINE'
        RETURNING last_seen_at
      `, [staff.id]);

      const row = result.rows[0];

      if (!row) {
        return res.status(409).json({
          ok: false,
          error: "ALO_DRIVER_NOT_APPROVED_OR_OFFLINE"
        });
      }

      return res.json({
        ok: true,
        lastSeenAt: row.last_seen_at
      });
    } catch (_error) {
      console.error("V3558 DRIVER HEARTBEAT FAILED");
      return res.status(503).json({
        ok: false,
        error: "DRIVER_HEARTBEAT_UNAVAILABLE"
      });
    }
  }
);

// V3572_RESTORED_GUARDED_CHECKOUT_ROUTES
aloNowRouter.post(
  "/admin/order-requests/:id/prepare-checkout",
  requireStaffAuth,
  async (req, res) => {
    const staff = getStaffUser(res);

    if (String(staff.role).toUpperCase() !== "ADMIN") {
      return res.status(403).json({
        ok: false,
        error: "ADMIN_REQUIRED"
      });
    }

    if (
      process.env.ALO_NOW_LIVE_DRAFT_CHECKOUT_ENABLED !== "true" ||
      process.env.ALO_NOW_LIVE_CHECKOUT_ORCHESTRATOR_ENABLED !== "true"
    ) {
      return res.status(503).json({
        ok: false,
        error: "CHECKOUT_NOT_RELEASED"
      });
    }

    const requestId = String(req.params.id || "");

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)
    ) {
      return res.status(400).json({
        ok: false,
        error: "INVALID_REQUEST_ID"
      });
    }

    try {
      const accessToken =
        await getCheckoutShopifyTokenV3062();

      const rawShop =
        aloNowCheckoutEnvV3062.shopify.shop
          .replace(/^https?:\/\//, "")
          .replace(/\/$/, "");

      const shopDomain =
        rawShop.endsWith(".myshopify.com")
          ? rawShop
          : rawShop + ".myshopify.com";

      if (
        !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(
          shopDomain
        )
      ) {
        throw new Error("INVALID_SHOPIFY_DOMAIN");
      }

      const result =
        await createAloNowLiveCheckoutV3060D(
          aloNowCheckoutPoolV3062,
          {
            requestId,
            shopDomain,
            accessToken
          }
        );

      if (!result.ok) {
        return res.status(
          result.status === "RECONCILE" ? 409 : 422
        ).json({
          ok: false,
          status: result.status,
          error: result.reason
        });
      }

      // Zahlungslink wird hier absichtlich NICHT
      // ausgegeben. Nur die geschuetzte Kundenroute
      // darf den gespeicherten Link zurueckgeben.
      return res.json({
        ok: true,
        status: "READY",
        checkoutAllowed: true
      });
    } catch (error) {
      console.error(
        "ALO NOW V3062 CHECKOUT ERROR",
        error instanceof Error
          ? error.message
          : "UNKNOWN_ERROR"
      );

      return res.status(500).json({
        ok: false,
        error: "CHECKOUT_PREPARATION_FAILED"
      });
    }
  }
);

// ALO_NOW_V4051_DISCOUNT_API
// V3918_CUSTOMER_COUPON: never create a second Shopify Draft Order.
// Apply discount only to a ready, existing Draft Order BEFORE its invoice link is opened.
aloNowRouter.post(
  "/order-requests/:id/discount-code",
  async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (
      process.env.ALO_NOW_CUSTOM_COUPONS_ENABLED !== "true" ||
      process.env.ALO_NOW_CUSTOMER_CHECKOUT_LINK_ENABLED !== "true" ||
      process.env.ALO_NOW_LIVE_DRAFT_CHECKOUT_ENABLED !== "true"
    ) return res.status(503).json({ok:false,error:"CHECKOUT_NOT_RELEASED"});

    const requestId=String(req.params.id??"");
    const token=req.body?.statusToken;
    // V3930_MULTI_COUPON: one atomic Shopify update for the complete code set.
    // A shipping code can ONLY be the special server-configured test code.
    const rawCodes:unknown=req.body?.codes ??
      (typeof req.body?.code==="string"?[req.body.code]:null);
    const requested=Array.isArray(rawCodes)?rawCodes:[];
    const codes=requested.map(x=>typeof x==="string"?x.trim():"");
    const uniqueCodes=new Set(codes.map(c=>c.toUpperCase()));
    const wantsFreeShipping=false;
    const shopifyCodes=codes;
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId) ||
        typeof token!=="string" || !/^[A-Za-z0-9_-]{43}$/.test(token) ||
        codes.length<1 || codes.length>5 || uniqueCodes.size!==codes.length ||
        !codes.every(c=>/^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/.test(c))) {
      return res.status(400).json({ok:false,error:"INVALID_COUPON_REQUEST"});
    }

    const {createHash}=await import("node:crypto");
    const {db}=await import("../database/db.js");
    const tokenHash=createHash("sha256").update(token).digest("hex");
    const moneyCents=(v:unknown):number|null=>{
      if(typeof v!=="string" || !/^(0|[1-9][0-9]{0,7})(?:\.[0-9]{1,2})?$/.test(v))return null;
      const [francs,decimal=""]=v.split(".");
      const n=Number(francs)*100+Number(decimal.padEnd(2,"0"));
      return Number.isSafeInteger(n)?n:null;
    };
    type Attempt={checkout_reference:string;status:string;checkout_link_issued_at:string|null;draft_order_id:string|null;invoice_url:string|null;expected_total_chf:string};
    let reference:string|null=null;
    let draftId:string|null=null;
    let originalCents:number|null=null;
    let reserved=false;
    const client=await db.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL lock_timeout='3s'");
      await client.query("SET LOCAL statement_timeout='10s'");
      const authorized=await client.query(`
        SELECT r.status,r.driver_user_id,r.reservation_expires_at,
               p.phase,p.payment_method,p.shopify_order_id,
               r.quote_status,r.verified_at,
               CASE WHEN r.quote_status='STANDARD' AND r.verified_at IS NOT NULL
                   AND r.quoted_delivery_fee_chf=12.90 AND r.verified_subtotal_chf>0
                 THEN r.verified_subtotal_chf+r.quoted_delivery_fee_chf
                 WHEN r.quote_status='MANUAL_APPROVAL' AND r.verified_at IS NOT NULL THEN (
                   SELECT o.total_chf FROM public.alo_now_manual_offers o
                   WHERE o.request_id=r.id AND o.status='ACCEPTED'
                     AND o.version=(SELECT MAX(v.version) FROM public.alo_now_manual_offers v WHERE v.request_id=r.id)
                     AND o.subtotal_chf=r.verified_subtotal_chf AND o.delivery_fee_chf>=12.90 AND o.extra_fee_chf>=0
                     AND o.total_chf=o.subtotal_chf+o.delivery_fee_chf+o.extra_fee_chf
                 ) END::text AS agreed_total,
               (r.status='DRIVER_ACCEPTED' AND r.driver_user_id IS NOT NULL AND r.reservation_expires_at>NOW()
                 OR r.status='CONTACTED' AND r.quote_status='MANUAL_APPROVAL' AND r.driver_user_id IS NULL
                 AND EXISTS(SELECT 1 FROM public.alo_now_merchant_acceptances m WHERE m.request_id=r.id
                   AND m.fulfillment_method='INTERNAL_DELIVERY' AND m.assigned_driver_id IS NULL
                   AND btrim(m.accepted_by)<>'' AND m.capacity_confirmed_at<=NOW() AND m.capacity_confirmed_until>NOW())) AS capacity_valid
        FROM public.alo_now_order_requests r
        JOIN public.alo_now_payment_states p ON p.request_id=r.id
        WHERE r.id=$1::uuid
          AND r.customer_status_token_hash=$2
          AND r.archived_at IS NULL AND r.workspace='AARAU'
        FOR UPDATE OF r,p
      `,[requestId,tokenHash]);
      const state=authorized.rows[0];
      if (!state || state.capacity_valid!==true ||
          state.phase!=="AWAITING_PAYMENT" || state.payment_method!=="ONLINE" ||
          state.shopify_order_id!=null) {
        await client.query("ROLLBACK");
        return res.status(409).json({ok:false,error:"CUSTOMER_CHECKOUT_NOT_READY"});
      }
      const found=await client.query<Attempt>(`
        SELECT checkout_reference::text,status,draft_order_id,
               checkout_link_issued_at::text,
               invoice_url,expected_total_chf::text
        FROM public.alo_now_checkout_attempts
        WHERE request_id=$1::uuid
        ORDER BY created_at DESC,checkout_reference DESC LIMIT 1
        FOR UPDATE
      `,[requestId]);
      const a=found.rows[0];
      const cents=a?moneyCents(a.expected_total_chf):null;
      // ALO_NOW_V4096_CHECKOUT_HANDOFF
      if(a?.checkout_link_issued_at){
        await client.query("ROLLBACK");
        return res.status(409).json({
          ok:false,
          checkoutReady:true,
          error:"CHECKOUT_ALREADY_OPENED"
        });
      }

      if(!a || a.status!=="READY" ||
         !/^gid:\/\/shopify\/DraftOrder\/[1-9][0-9]*$/.test(a.draft_order_id??"") ||
         !a.invoice_url || !a.invoice_url.startsWith("https://") ||
         cents===null || cents<=0 || cents!==moneyCents(state.agreed_total)) {
        await client.query("ROLLBACK");
        return res.status(409).json({ok:false,error:"DRAFT_NOT_READY"});
      }
      reference=a.checkout_reference;
      draftId=a.draft_order_id;
      originalCents=cents;
      const gate=await client.query(`
        UPDATE public.alo_now_checkout_attempts
        SET status='CREATING'
        WHERE request_id=$1::uuid AND checkout_reference=$2::uuid
          AND status='READY'
          AND checkout_link_issued_at IS NULL
        RETURNING request_id
      `,[requestId,reference]);
      if(gate.rowCount!==1)throw new Error("COUPON_GATE_CONFLICT");
      await client.query("COMMIT");
      reserved=true;
    } catch(error) {
      await client.query("ROLLBACK").catch(()=>{});
      console.error("V3918 COUPON LOCK FAILED",error instanceof Error?error.message:"UNKNOWN");
      return res.status(503).json({ok:false,error:"COUPON_UNAVAILABLE"});
    } finally { client.release(); }

    // A DB CREATING gate temporarily prevents the customer from fetching
    // an invoice link while Shopify updates the existing draft.
    let completed=false;
    let definitiveInvalid=false;
    let totalCHF:string|undefined;
    let discountCHF:string|undefined;
    let newInvoiceUrl:string|undefined;
    try {
      const tokenValue=await getCheckoutShopifyTokenV3062();
      const rawShop=aloNowCheckoutEnvV3062.shopify.shop
        .replace(/^https?:\/\//,"").replace(/\/$/,"");
      const domain=rawShop.endsWith(".myshopify.com")?rawShop:rawShop+".myshopify.com";
      if(!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(domain))
        throw new Error("INVALID_SHOP");
      const gql=async (query:string,variables:Record<string,unknown>)=>{
        const response=await fetch(`https://${domain}/admin/api/2026-07/graphql.json`,{
          method:"POST",headers:{"Content-Type":"application/json","X-Shopify-Access-Token":tokenValue},
          body:JSON.stringify({query,variables}),signal:AbortSignal.timeout(14000)
        });
        if(!response.ok)throw new Error("SHOPIFY_HTTP_"+response.status);
        const parsed:unknown=await response.json();
        if(!parsed || typeof parsed!=="object")throw new Error("SHOPIFY_RESPONSE_INVALID");
        const object=parsed as Record<string,unknown>;
        if(Array.isArray(object.errors) && object.errors.length)throw new Error("SHOPIFY_GRAPHQL_ERRORS");
        return object.data as Record<string,unknown>;
      };
      const fields=`id status discountCodes invoiceUrl
        shippingLine { title originalPriceSet { shopMoney { amount currencyCode } } }
        totalPriceSet { shopMoney { amount currencyCode } }
        totalDiscountsSet { shopMoney { amount currencyCode } }`;
      const info=await gql(`query AloNowCouponCurrent($id:ID!){draftOrder(id:$id){${fields}}}`,{id:draftId});
      const draft=info?.draftOrder as Record<string,unknown>|null;
      if(!draft || draft.id!==draftId || draft.status!=="OPEN")throw new Error("DRAFT_NOT_OPEN");
      const existing=Array.isArray(draft.discountCodes)?draft.discountCodes:[];
      // An already-applied set can be retained, but never silently removed.
      // Shopify decides whether eligible product/order codes combine.
      if(existing.some(x=>typeof x!=="string" ||
        !shopifyCodes.some(c=>c.toUpperCase()===String(x).toUpperCase()))){
        definitiveInvalid=true;
        throw new Error("EXISTING_DISCOUNT_CANNOT_BE_REMOVED");
      }
      const shipping=draft.shippingLine as {
        title?:string;originalPriceSet?:{shopMoney?:{amount?:string;currencyCode?:string}}
      }|null;
      const shippingCents=moneyCents(shipping?.originalPriceSet?.shopMoney?.amount);
      if(shippingCents===null || shipping?.originalPriceSet?.shopMoney?.currencyCode!=="CHF")throw new Error("SHIPPING_PRICE_NOT_VERIFIED");
      const baseCents=originalCents??0;
      const input:Record<string,unknown>={
        discountCodes:shopifyCodes,
        allowDiscountCodesInCheckout:true,acceptAutomaticDiscounts:false
      };
      const mutation=await gql(`mutation AloNowApplyCustomerCoupon($id:ID!,$input:DraftOrderInput!){
        draftOrderUpdate(id:$id,input:$input){draftOrder{${fields}} userErrors{field message}}
      }`,{id:draftId,input});
      const result=mutation?.draftOrderUpdate as Record<string,unknown>|null;
      if(!result)throw new Error("SHOPIFY_COUPON_RESULT_MISSING");
      const errors=result.userErrors;
      if(Array.isArray(errors) && errors.length){
        const again=await gql(`query VerifyCoupon($id:ID!){draftOrder(id:$id){${fields}}}`,{id:draftId});
        definitiveInvalid=JSON.stringify(again?.draftOrder)===JSON.stringify(draft);
        throw new Error("INVALID_SHOPIFY_DISCOUNT");
      }
      const updated=result.draftOrder as Record<string,unknown>|null;
      if(!updated || updated.id!==draftId || updated.status!=="OPEN")throw new Error("DRAFT_UPDATE_INVALID");
      const codes=updated.discountCodes;
      const totalMoney=(updated.totalPriceSet as {shopMoney?:{amount?:string;currencyCode?:string}}|null)?.shopMoney;
      const discountMoney=(updated.totalDiscountsSet as {shopMoney?:{amount?:string;currencyCode?:string}}|null)?.shopMoney;
      const net=moneyCents(totalMoney?.amount);
      const disc=moneyCents(discountMoney?.amount);
      if (shopifyCodes.length>0 && net===baseCents && disc===0 &&
          Array.isArray(updated.discountCodes) && updated.discountCodes.length===0) {
        // Shopify explicitly ignored the invalid/ineligible coupon.
        // Draft total and applied codes are unchanged: safe to reopen checkout.
        definitiveInvalid=JSON.stringify(updated)===JSON.stringify(draft);
        throw new Error("INVALID_DISCOUNT_CODE");
      }
      if(JSON.stringify(updated)===JSON.stringify(draft)){
         const existingSet=new Set(existing.map(
           code=>String(code).toUpperCase()
         ));
         if(shopifyCodes.some(
           code=>!existingSet.has(code.toUpperCase())
         )){
           definitiveInvalid=true;
           throw new Error("INVALID_DISCOUNT_CODE");
         }
       }

       const applied=updated.discountCodes;
      const appliedSet=Array.isArray(applied)?new Set(
        applied.map(c=>String(c).toUpperCase())):new Set<string>();
      const desiredSet=new Set(shopifyCodes.map(c=>c.toUpperCase()));
      const shippingAfter=updated.shippingLine as {
        originalPriceSet?:{shopMoney?:{amount?:string;currencyCode?:string}}
      }|null;
      const shippedCents=moneyCents(shippingAfter?.originalPriceSet?.shopMoney?.amount);
      if(totalMoney?.currencyCode!=="CHF" || discountMoney?.currencyCode!=="CHF" ||
         net===null||disc===null||originalCents===null||net<0||
         (shopifyCodes.length>0&&disc<=0) ||
         net+disc!==baseCents ||
         appliedSet.size!==desiredSet.size ||
         [...desiredSet].some(c=>!appliedSet.has(c)) ||
         (shippedCents!==shippingCents ||
           shippingAfter?.originalPriceSet?.shopMoney?.currencyCode!=="CHF")){
        // An unsupported shipping code will not be treated as an applied code.
        // Uncertain partial mutations are blocked until reconciliation.
        throw new Error("SHOPIFY_COUPON_RECONCILE");
      }
      const url=updated.invoiceUrl;
      if(typeof url!=="string"||url.length>2048)throw new Error("INVOICE_MISSING");
      const parsedUrl=new URL(url);
      if(parsedUrl.protocol!=="https:"||parsedUrl.username||parsedUrl.password)throw new Error("INVALID_INVOICE_URL");
      newInvoiceUrl=url;
      totalCHF=(net/100).toFixed(2);
      discountCHF=(disc/100).toFixed(2);
      completed=true;
    } catch(error) {
      console.error("V3918 COUPON SHOPIFY",error instanceof Error?error.message:"UNKNOWN");
    }

    if (!reserved||!reference)return res.status(503).json({ok:false,error:"COUPON_UNAVAILABLE"});
    const finish=await db.connect();
    try {
      await finish.query("BEGIN");
      // On uncertain Shopify outcomes keep RECONCILE to prevent stale-price checkout.
      const status=completed||definitiveInvalid?"READY":"RECONCILE";
      const update=await finish.query(`
        UPDATE public.alo_now_checkout_attempts
        SET status=$3,
            invoice_url=CASE WHEN $4::text IS NOT NULL THEN $4 ELSE invoice_url END,
            updated_at=NOW()
        WHERE request_id=$1::uuid AND checkout_reference=$2::uuid
          AND status='CREATING'
        RETURNING request_id
      `,[requestId,reference,status,newInvoiceUrl??null]);
      if(update.rowCount!==1)throw new Error("COUPON_FINALIZE_CONFLICT");
      await finish.query("COMMIT");
    } catch(error) {
      await finish.query("ROLLBACK").catch(()=>{});
      console.error("V3918 COUPON FINALIZE",error instanceof Error?error.message:"UNKNOWN");
      return res.status(503).json({ok:false,error:"COUPON_RECONCILIATION_REQUIRED"});
    } finally {finish.release();}
    if(!completed)return res.status(definitiveInvalid?422:503).json({ok:false,checkoutReady:definitiveInvalid,error:definitiveInvalid?"INVALID_DISCOUNT_CODE":"COUPON_RECONCILIATION_REQUIRED"});
    return res.json({ok:true,checkoutReady:true,discountCHF,totalCHF,
      appliedCodes:codes,freeShippingApplied:wantsFreeShipping});
  }
);

aloNowRouter.post(
  "/order-requests/:id/checkout-link",
  async (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    if (
      process.env.ALO_NOW_CUSTOMER_CHECKOUT_LINK_ENABLED !== "true"
    ) {
      return res.status(503).json({
        ok: false,
        error: "CUSTOMER_CHECKOUT_NOT_ENABLED"
      });
    }

    const requestId = String(req.params.id ?? "");
    const token = req.body?.statusToken;

    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (
      !uuid.test(requestId) ||
      typeof token !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(token)
    ) {
      return res.status(400).json({
        ok: false,
        error: "INVALID_CHECKOUT_AUTHORIZATION"
      });
    }

    try {
      const {createHash} = await import("node:crypto");
      const {db} = await import("../database/db.js");

      const tokenHash = createHash("sha256")
        .update(token)
        .digest("hex");

      const checkoutClient=await db.connect();

      try{
        await checkoutClient.query("BEGIN");
        await checkoutClient.query(
          "SET LOCAL lock_timeout='3s'"
        );

        const locked=await checkoutClient.query(`
          SELECT r.id
          FROM public.alo_now_order_requests r
          JOIN public.alo_now_payment_states p
            ON p.request_id=r.id
          WHERE r.id=$1::uuid
            AND r.customer_status_token_hash=$2
            AND r.archived_at IS NULL
            AND p.phase='AWAITING_PAYMENT'
            AND p.shopify_order_id IS NULL
          FOR UPDATE OF r,p
        `,[requestId,tokenHash]);

        if(locked.rowCount!==1){
          return res.status(409).json({
            ok:false,
            error:"CHECKOUT_NOT_AVAILABLE"
          });
        }

        await checkoutClient.query(`
          SELECT checkout_reference
          FROM public.alo_now_checkout_attempts
          WHERE request_id=$1::uuid
          ORDER BY created_at DESC,
                   checkout_reference DESC
          LIMIT 1
          FOR UPDATE
        `,[requestId]);

      const result = await checkoutClient.query<{
        status: string;
        payment_phase: string | null;
        payment_method: string | null;
        checkout_status: string | null;
        invoice_url: string | null;
        draft_order_id: string | null;
        checkout_link_issued_at: string | null;
        expected_total_chf: string | null;
      }>(`
        SELECT
          r.status,
          p.phase AS payment_phase,
          p.payment_method,
          a.status AS checkout_status,
          a.invoice_url,
          a.draft_order_id,
          a.checkout_link_issued_at::text,
          a.expected_total_chf::text
        FROM public.alo_now_order_requests r
        LEFT JOIN public.alo_now_payment_states p
          ON p.request_id = r.id
        LEFT JOIN LATERAL (
          -- V3517_LATEST_CHECKOUT
          SELECT
            latest_attempt.status,
            latest_attempt.invoice_url,
            latest_attempt.draft_order_id,
            latest_attempt.checkout_link_issued_at,
            latest_attempt.expected_total_chf
          FROM public.alo_now_checkout_attempts latest_attempt
          WHERE latest_attempt.request_id = r.id
          ORDER BY latest_attempt.created_at DESC,
                   latest_attempt.checkout_reference DESC
          LIMIT 1
        ) a ON TRUE
        WHERE r.id = $1
          AND r.archived_at IS NULL
          -- V3582_CHECKOUT_RESERVATION_GUARD
          AND (
            (
              r.status = 'DRIVER_ACCEPTED'
              AND r.driver_user_id IS NOT NULL
              AND r.reservation_expires_at > NOW()
            )
            OR (
              r.status IN ('PENDING_REVIEW', 'CONTACTED')
              AND r.driver_user_id IS NULL
              AND EXISTS (
                SELECT 1
                FROM public.alo_now_merchant_acceptances mi
                WHERE mi.request_id = r.id
                  AND mi.fulfillment_method = 'INTERNAL_DELIVERY'
                  AND mi.assigned_driver_id IS NULL
                  AND btrim(mi.accepted_by) <> ''
                  AND mi.capacity_confirmed_at <= NOW()
                  AND mi.capacity_confirmed_until > NOW()
              )
            )
          )
          AND NOT EXISTS (
            SELECT 1
            FROM public.alo_now_merchant_acceptances merchant
            WHERE merchant.request_id = r.id
              AND merchant.capacity_confirmed_until <= NOW()
          )
          AND r.customer_status_token_hash = $2
          AND r.workspace = 'AARAU'
          AND a.status = 'READY'
          AND a.invoice_url IS NOT NULL
          AND length(a.invoice_url) > 8
          AND a.expected_total_chf::numeric = (
                CASE
                  WHEN r.quote_status = 'STANDARD'
                    AND r.verified_at IS NOT NULL
                    AND r.verified_subtotal_chf > 0
                    AND r.quoted_delivery_fee_chf = 12.90
                  THEN
                    r.verified_subtotal_chf
                    + r.quoted_delivery_fee_chf

                  WHEN r.quote_status = 'MANUAL_APPROVAL'
                    AND r.verified_at IS NOT NULL
                  THEN (
                    SELECT mo.total_chf
                    FROM public.alo_now_manual_offers mo
                    WHERE mo.request_id = r.id
                      AND mo.version = (
                        SELECT MAX(latest.version)
                        FROM public.alo_now_manual_offers latest
                        WHERE latest.request_id = r.id
                      )
                      AND mo.status = 'ACCEPTED'
                      AND mo.subtotal_chf =
                          r.verified_subtotal_chf
                      AND mo.delivery_fee_chf >= 12.90
                      AND mo.extra_fee_chf >= 0
                      AND mo.total_chf =
                          mo.subtotal_chf
                          + mo.delivery_fee_chf
                          + mo.extra_fee_chf
                    LIMIT 1
                  )
                  ELSE NULL
                END
              )
          -- V3503_CUSTOMER_INTERNAL_CHECKOUT
          AND (
            (
              r.status = 'DRIVER_ACCEPTED'
              AND r.driver_user_id IS NOT NULL
              AND r.reservation_expires_at > clock_timestamp()
            )
            OR (
              r.status IN ('PENDING_REVIEW', 'CONTACTED')
              AND EXISTS (
                SELECT 1
                FROM public.alo_now_merchant_acceptances m
                WHERE m.request_id = r.id
                  AND m.fulfillment_method = 'INTERNAL_DELIVERY'
                  AND m.capacity_confirmed_at <= clock_timestamp()
                  AND m.capacity_confirmed_until > clock_timestamp()
                  AND btrim(m.accepted_by) <> ''
                  AND m.assigned_driver_id IS NULL
              )
              AND (
                r.quote_status = 'STANDARD'
                OR (
                  r.quote_status = 'MANUAL_APPROVAL'
                  AND r.verified_at IS NOT NULL
                  AND EXISTS (
                    SELECT 1
                    FROM public.alo_now_manual_offers mo
                    WHERE mo.request_id = r.id
                      AND mo.status = 'ACCEPTED'
                      AND mo.version = (
                        SELECT MAX(latest.version)
                        FROM public.alo_now_manual_offers latest
                        WHERE latest.request_id = r.id
                      )
                      AND mo.subtotal_chf = r.verified_subtotal_chf
                      AND mo.delivery_fee_chf >= 12.90
                      AND mo.extra_fee_chf >= 0
                      AND mo.total_chf =
                          mo.subtotal_chf
                          + mo.delivery_fee_chf
                          + mo.extra_fee_chf
                  )
                )
              )
            )
          )
        LIMIT 1
      `, [requestId, tokenHash]);

      const row = result.rows[0];

      if (!row) {
        return res.status(404).json({
          ok: false,
          error: "CHECKOUT_NOT_AVAILABLE"
        });
      }

      if (
        row.payment_phase !== "AWAITING_PAYMENT" ||
        row.payment_method !== "ONLINE" ||
        row.checkout_status !== "READY" ||
        !row.invoice_url
      ) {
        return res.status(409).json({
          ok: false,
          error: "CHECKOUT_NOT_READY"
        });
      }

      let url: URL;

      try {
        url = new URL(row.invoice_url);
      } catch {
        return res.status(503).json({
          ok: false,
          error: "INVALID_STORED_CHECKOUT_LINK"
        });
      }

      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        row.invoice_url.length > 2048
      ) {
        return res.status(503).json({
          ok: false,
          error: "INVALID_STORED_CHECKOUT_LINK"
        });
      }


      // ALO_NOW_V4054_DISCOUNT_HYDRATION
      // Shopify is the authoritative source for applied discounts.
      let discountState: {
        appliedCodes: string[];
        discountCHF: string;
        totalCHF: string;
      } | null = null;

      if (
        process.env.ALO_NOW_CUSTOM_COUPONS_ENABLED === "true"
      ) {
        try {
          const draftId=row.draft_order_id;

          if (
            !draftId ||
            !/^gid:\/\/shopify\/DraftOrder\/[1-9][0-9]*$/.test(draftId)
          ) throw new Error("INVALID_DRAFT_ID");

          const shopToken=await getCheckoutShopifyTokenV3062();

          const rawShop=aloNowCheckoutEnvV3062.shopify.shop
            .replace(/^https?:\/\//,"")
            .replace(/\/$/,"");

          const domain=rawShop.endsWith(".myshopify.com")
            ?rawShop:rawShop+".myshopify.com";

          if(!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(domain))
            throw new Error("INVALID_SHOPIFY_DOMAIN");

          const response=await fetch(
            `https://${domain}/admin/api/2026-07/graphql.json`,
            {
              method:"POST",
              headers:{
                "Content-Type":"application/json",
                "X-Shopify-Access-Token":shopToken
              },
              body:JSON.stringify({
                query:`query AloNowDiscountState($id:ID!){
                  draftOrder(id:$id){
                    id
                    status
                    discountCodes
                    invoiceUrl
                    totalPriceSet{
                      shopMoney{amount currencyCode}
                    }
                    totalDiscountsSet{
                      shopMoney{amount currencyCode}
                    }
                  }
                }`,
                variables:{id:draftId}
              }),
              signal:AbortSignal.timeout(10000)
            }
          );

          if(!response.ok)
            throw new Error("SHOPIFY_DISCOUNT_READ_FAILED");

          const payload=await response.json();

          if(payload.errors?.length)
            throw new Error("SHOPIFY_GRAPHQL_ERRORS");

          const draft=payload.data?.draftOrder;

          if(
            !draft ||
            draft.id!==draftId ||
            draft.status!=="OPEN" ||
            draft.invoiceUrl!==row.invoice_url
          ) throw new Error("DRAFT_STATE_CHANGED");

          const total=draft.totalPriceSet?.shopMoney;
          const discount=draft.totalDiscountsSet?.shopMoney;

          const cents=(value:unknown):number=>{
            if(
              typeof value!=="string" ||
              !/^\d{1,8}(?:\.\d{1,2})?$/.test(value)
            ) throw new Error("INVALID_MONEY");

            return Math.round(Number(value)*100);
          };

          const net=cents(total?.amount);
          const saved=cents(discount?.amount);
          const original=cents(row.expected_total_chf);

          if(
            total?.currencyCode!=="CHF" ||
            discount?.currencyCode!=="CHF" ||
            net+saved!==original ||
            !Array.isArray(draft.discountCodes) ||
            draft.discountCodes.length>5 ||
            !draft.discountCodes.every(
              (code:unknown)=>typeof code==="string"
            )
          ) throw new Error("DISCOUNT_TOTAL_NOT_VERIFIED");

          // Recheck readiness after the external network read.
          const verified=await checkoutClient.query(`
            SELECT a.request_id
            FROM public.alo_now_checkout_attempts a
            JOIN public.alo_now_order_requests r
              ON r.id=a.request_id
            JOIN public.alo_now_payment_states p
              ON p.request_id=r.id
            WHERE a.request_id=$1::uuid
              AND r.customer_status_token_hash=$2
              AND r.archived_at IS NULL
              AND a.draft_order_id=$3
              AND a.status='READY'
              AND a.invoice_url=$4
              AND p.phase='AWAITING_PAYMENT'
              AND p.payment_method='ONLINE'
              AND p.shopify_order_id IS NULL
              AND NOT EXISTS(
                SELECT 1
                FROM public.alo_now_merchant_acceptances m
                WHERE m.request_id=r.id
                  AND m.capacity_confirmed_until<=NOW()
              )
              AND (
                (
                  r.status='DRIVER_ACCEPTED'
                  AND r.driver_user_id IS NOT NULL
                  AND r.reservation_expires_at>NOW()
                )
                OR (
                  r.status='CONTACTED'
                  AND r.driver_user_id IS NULL
                  AND EXISTS(
                    SELECT 1
                    FROM public.alo_now_merchant_acceptances m
                    WHERE m.request_id=r.id
                      AND m.fulfillment_method='INTERNAL_DELIVERY'
                      AND m.assigned_driver_id IS NULL
                      AND m.capacity_confirmed_at<=NOW()
                      AND m.capacity_confirmed_until>NOW()
                  )
                )
              )
          `,[requestId,tokenHash,draftId,row.invoice_url]);

          if(verified.rowCount!==1)
            throw new Error("CHECKOUT_STATE_CHANGED");

          discountState={
            appliedCodes:draft.discountCodes.map(
              (code:string)=>code.toUpperCase()
            ),
            discountCHF:(saved/100).toFixed(2),
            totalCHF:(net/100).toFixed(2)
          };

        }catch(error){
          console.error(
            "ALO NOW V4054 DISCOUNT STATE",
            error instanceof Error?error.message:"UNKNOWN"
          );

          return res.status(503).json({
            ok:false,
            checkoutAllowed:false,
            error:"DISCOUNT_STATE_NOT_VERIFIED"
          });
        }
      }

      const couponMode=
        process.env.ALO_NOW_CUSTOM_COUPONS_ENABLED==="true";

      const release=
        !couponMode || req.body?.releaseCheckout===true;

      if(couponMode && release){

        const requestedCodes=req.body?.expectedCodes;

        if(!discountState ||
           req.body?.expectedTotalCHF!==discountState.totalCHF ||
           !Array.isArray(requestedCodes) ||
           JSON.stringify(
             requestedCodes.map(x=>String(x).toUpperCase()).sort()
           )!==JSON.stringify(
             [...discountState.appliedCodes].sort()
           )){
          return res.status(409).json({
            ok:false,
            error:"CHECKOUT_TOTAL_CHANGED"
          });
        }
      }

      if(release){

        const issued=await checkoutClient.query(`
          UPDATE public.alo_now_checkout_attempts
          SET checkout_link_issued_at=
            COALESCE(checkout_link_issued_at,NOW())
          WHERE request_id=$1::uuid
            AND draft_order_id=$2
            AND status='READY'
            AND invoice_url=$3
          RETURNING checkout_reference
        `,[requestId,row.draft_order_id,row.invoice_url]);

        if(issued.rowCount!==1){
          throw new Error("CHECKOUT_RELEASE_CONFLICT");
        }
      }

      await checkoutClient.query("COMMIT");

      return res.json({
        ...(discountState??{}),
        ok:true,
        requestId,
        checkoutAllowed:true,
        checkoutLocked:
          release || row.checkout_link_issued_at!==null,
        checkoutPreview:!release,
        ...(release?{checkoutUrl:row.invoice_url}:{}),
        paymentConfirmed:false,
        message:"Shopify-Zahlungsseite bereit."
      });

      }finally{
        await checkoutClient.query("ROLLBACK").catch(()=>{});
        checkoutClient.release();
      }

    } catch (error) {
      console.error(
        "ALO NOW CUSTOMER CHECKOUT LINK FAILED",
        error instanceof Error ? error.name : "UNKNOWN"
      );

      return res.status(503).json({
        ok: false,
        error: "CHECKOUT_LINK_UNAVAILABLE"
      });
    }
  }
);


// V3590_CHECKOUT_AFTER_CLAIM
// Feature standardmaessig AUS.
// Shopify-Aktion ausschliesslich nach Datenbank-COMMIT.
async function prepareCheckoutAfterClaimV3590(
  requestId: string
): Promise<{attempted: boolean; prepared: boolean}> {
  if (
    process.env.ALO_NOW_AUTO_CHECKOUT_AFTER_CLAIM_ENABLED !== "true" ||
    process.env.ALO_NOW_LIVE_DRAFT_CHECKOUT_ENABLED !== "true" ||
    process.env.ALO_NOW_LIVE_CHECKOUT_ORCHESTRATOR_ENABLED !== "true"
  ) {
    return {attempted: false, prepared: false};
  }

  try {
    const accessToken =
      await getCheckoutShopifyTokenV3062();

    const rawShop =
      aloNowCheckoutEnvV3062.shopify.shop
        .replace(/^https?:\/\//, "")
        .replace(/\/$/, "");

    const shopDomain =
      rawShop.endsWith(".myshopify.com")
        ? rawShop
        : rawShop + ".myshopify.com";

    if (
      !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(
        shopDomain
      )
    ) {
      throw new Error("INVALID_SHOPIFY_DOMAIN");
    }

    const result =
      await createAloNowLiveCheckoutV3060D(
        aloNowCheckoutPoolV3062,
        {
          requestId,
          shopDomain,
          accessToken
        }
      );

    if (!result.ok) {
      console.error(
        "ALO NOW V3590 CHECKOUT NOT READY",
        result.reason
      );

      return {attempted: true, prepared: false};
    }

    return {attempted: true, prepared: true};
  } catch (error) {
    console.error(
      "ALO NOW V3590 CHECKOUT FAILED",
      error instanceof Error ? error.name : "UNKNOWN"
    );

    return {attempted: true, prepared: false};
  }
}

// V3579_ATOMIC_SELF_ASSIGNMENT
// Separater, deaktivierter Übernahmeweg.
// Erst Übernahme und Zahlungsstatus committen; Shopify separat vorbereiten.
aloNowRouter.post(
  "/admin/order-requests/:id/self-assign",
  requireStaffAuth,
  async (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    if (
      process.env.ALO_NOW_REQUESTS_ENABLED !== "true" ||
      process.env.ALO_NOW_MANUAL_OFFERS_ENABLED !== "true" ||
      process.env.ALO_NOW_ATOMIC_SELF_ASSIGN_ENABLED !== "true"
    ) {
      return res.status(503).json({
        ok: false, error: "SELF_ASSIGN_DISABLED"
      });
    }

    const staff = getStaffUser(res);
    const role = String(staff.role ?? "").toUpperCase();
    if (role !== "ADMIN" && role !== "MANAGER") {
      return res.status(403).json({
        ok: false, error: "FORBIDDEN"
      });
    }

    const id = String(req.params.id ?? "");
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuid.test(id)) {
      return res.status(400).json({
        ok: false, error: "INVALID_REQUEST_ID"
      });
    }

    const staffId = String(staff.id);
    const allowedWorkspaces = role === "ADMIN"
      ? ["AARAU", "OLTEN"]
      : (staff.allowedWorkspaces ?? []).filter(
          (w: string) => w === "AARAU" || w === "OLTEN"
        );

    if (allowedWorkspaces.length === 0) {
      return res.status(403).json({
        ok: false, error: "NO_WORKSPACE_ACCESS"
      });
    }

    const { db } = await import("../database/db.js");
    const { randomUUID } = await import("node:crypto");
    const client = await db.connect();
    let transaction = false;

    try {
      await client.query("BEGIN");
      transaction = true;
      await client.query("SET LOCAL lock_timeout = '3s'");
      await client.query("SET LOCAL statement_timeout = '12s'");

      // Die Anfrage ist unser gemeinsamer Lock für konkurrierende Aktionen.
      const requestResult = await client.query<{
        status: string;
        quote_status: string;
        verified_at: Date | null;
        verified_subtotal_chf: string;
        driver_user_id: string | null;
      }>(`
        SELECT status, quote_status, verified_at,
               verified_subtotal_chf, driver_user_id
        FROM public.alo_now_order_requests
        WHERE id = $1
          AND workspace = ANY($2::text[])
          AND archived_at IS NULL
        FOR UPDATE
      `, [id, allowedWorkspaces]);

      const request = requestResult.rows[0];

      if (!request) {
        await client.query("ROLLBACK");
        transaction = false;
        return res.status(404).json({
          ok: false, error: "REQUEST_NOT_FOUND"
        });
      }

      if (
        !["PENDING_REVIEW", "CONTACTED"].includes(request.status) ||
        request.quote_status !== "MANUAL_APPROVAL" ||
        !request.verified_at ||
        request.driver_user_id !== null
      ) {
        await client.query("ROLLBACK");
        transaction = false;
        return res.status(409).json({
          ok: false, error: "REQUEST_NOT_ELIGIBLE"
        });
      }

      // Ausschliesslich das NEUESTE Angebot zählt.
      const offerResult = await client.query<{
        status: string;
        total_chf: string;
      }>(`
        SELECT status, total_chf::text
        FROM public.alo_now_manual_offers
        WHERE request_id = $1
          AND version = (
            SELECT MAX(version)
            FROM public.alo_now_manual_offers
            WHERE request_id = $1
          )
          AND status = 'ACCEPTED'
          AND subtotal_chf = $2::numeric
          AND delivery_fee_chf >= 12.90
          AND extra_fee_chf >= 0
          AND total_chf =
              subtotal_chf + delivery_fee_chf + extra_fee_chf
        LIMIT 1
      `, [id, request.verified_subtotal_chf]);

      const offer = offerResult.rows[0];

      if (!offer) {
        await client.query("ROLLBACK");
        transaction = false;
        return res.status(409).json({
          ok: false, error: "LATEST_OFFER_NOT_ACCEPTED"
        });
      }

      // Frühere Zuweisungen und Zahlungsversuche nicht überschreiben.
      const existing = await client.query<{
        acceptance_exists: boolean;
        payment_blocked: boolean;
        checkout_exists: boolean;
      }>(`
        SELECT
          EXISTS (
            SELECT 1 FROM public.alo_now_merchant_acceptances
            WHERE request_id = $1
          ) AS acceptance_exists,
          EXISTS (
            SELECT 1 FROM public.alo_now_payment_states
            WHERE request_id = $1
              AND (
                phase NOT IN ('AWAITING_DRIVER', 'DRIVER_ACCEPTED')
                OR payment_method IS NOT NULL
              )
          ) AS payment_blocked,
          EXISTS (
            SELECT 1 FROM public.alo_now_checkout_attempts
            WHERE request_id = $1
          ) AS checkout_exists
      `, [id]);

      const prior = existing.rows[0];

      if (
        !prior ||
        prior.acceptance_exists ||
        prior.payment_blocked ||
        prior.checkout_exists
      ) {
        await client.query("ROLLBACK");
        transaction = false;
        return res.status(409).json({
          ok: false, error: "ASSIGNMENT_OR_PAYMENT_EXISTS"
        });
      }

      // Die übernehmende Person wird gespeichert.
      // INTERN erlaubt laut vorhandenem Schema keine assigned_driver_id.
      await client.query(`
        INSERT INTO public.alo_now_merchant_acceptances (
          request_id, fulfillment_method, assigned_driver_id,
          accepted_by, capacity_confirmed_at,
          capacity_confirmed_until
        )
        VALUES (
          $1, 'INTERNAL_DELIVERY', NULL, $2,
          NOW(), NOW() + INTERVAL '15 minutes'
        )
      `, [id, staffId]);

      await client.query(`
        UPDATE public.alo_now_order_requests
        -- V3593_INTERNAL_FULFILLMENT_FIX
        -- Verantwortlicher bleibt in merchant_acceptances.accepted_by.
        -- Keine Fahrer-ID und kein DRIVER_ACCEPTED-Status.
        SET status = 'CONTACTED',
            driver_user_id = NULL,
            driver_accepted_at = NULL,
            reservation_expires_at = NULL,
            updated_at = NOW()
        WHERE id = $1
          AND status IN ('PENDING_REVIEW', 'CONTACTED')
      `, [id]);

      // Noch keine Zahlung: Nur Erlaubnis, Checkout vorzubereiten.
      // V3581_PAYMENT_STATE_TRANSITION
      // Bestehende Vorstufen atomar aktualisieren;
      // nie bestätigte, abgelaufene oder stornierte Zahlungen.
      const paymentUpdate = await client.query(`
        UPDATE public.alo_now_payment_states
        SET phase = 'AWAITING_PAYMENT',
            payment_method = 'ONLINE',
            version = version + 1,
            updated_at = NOW()
        WHERE request_id = $1
          AND phase IN ('AWAITING_DRIVER', 'DRIVER_ACCEPTED')
          AND payment_method IS NULL
        RETURNING request_id
      `, [id]);

      if (paymentUpdate.rowCount === 0) {
        const paymentCheck = await client.query(`
          SELECT 1
          FROM public.alo_now_payment_states
          WHERE request_id = $1
          LIMIT 1
        `, [id]);

        if (paymentCheck.rowCount !== 0) {
          throw new Error('PAYMENT_STATE_CONFLICT');
        }

        await client.query(`
          INSERT INTO public.alo_now_payment_states (
            id, request_id, phase, payment_method
          )
          VALUES ($1, $2, 'AWAITING_PAYMENT', 'ONLINE')
        `, [randomUUID(), id]);
      }

      await client.query("COMMIT");
      transaction = false;
      const checkoutV3590 =
        await prepareCheckoutAfterClaimV3590(id);

      return res.json({
        ok: true,
        action: "SELF_ASSIGNED",
        status: "CONTACTED",
        paymentPhase: "AWAITING_PAYMENT",
        amountCHF: offer.total_chf,
        checkoutAllowed: checkoutV3590.prepared,
        checkoutPrepared: checkoutV3590.prepared
      });
    } catch (error) {
      if (transaction) {
        await client.query("ROLLBACK").catch(() => undefined);
      }
      console.error(
        "ALO NOW SELF ASSIGN FAILED",
        error instanceof Error ? error.name : "UNKNOWN"
      );
      return res.status(503).json({
        ok: false, error: "SELF_ASSIGN_UNAVAILABLE"
      });
    } finally {
      client.release();
    }
  }
);

// ALO_NOW_V4161B_GPS_ROUTER
aloNowRouter.use(aloNowGpsRouter);
