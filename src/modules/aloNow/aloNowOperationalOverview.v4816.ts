import {createHash} from "node:crypto";

// ALO_NOW_V4816_OPERATIONAL_OVERVIEW
// Read-only operational projection.
// No payment, fulfillment or inventory mutations.

import {db} from "../../database/db.js";

import {
  deriveOperationalStatusV4814
} from "./aloNowOperationalStatus.v4814.js";

import {
  readAloNowPaymentEvidenceV4815
} from "./aloNowPaymentEvidence.v4815.js";

// ALO_V4817_OVERVIEW_CACHE

type PaymentEvidenceV4817 = Awaited<
  ReturnType<typeof readAloNowPaymentEvidenceV4815>
>;

const overviewCacheV4817=new Map<
  string,
  {
    expiresAt:number;
    promise:Promise<PaymentEvidenceV4817>;
  }
>();

async function readOverviewPaymentV4817(
  orderId:string
):Promise<PaymentEvidenceV4817>{

  const numeric=orderId.trim().replace(
    /^gid:\/\/shopify\/Order\//,""
  );

  if(!/^[1-9][0-9]*$/.test(numeric)){
    throw new Error("INVALID_SHOPIFY_ORDER_ID");
  }

  const now=Date.now();

  for(const [key,value] of overviewCacheV4817){
    if(value.expiresAt<=now){
      overviewCacheV4817.delete(key);
    }
  }

  const cached=overviewCacheV4817.get(numeric);

  if(cached)return cached.promise;

  if(overviewCacheV4817.size>=256){
    throw new Error("OVERVIEW_CACHE_CAPACITY");
  }

  const promise=readAloNowPaymentEvidenceV4815(
    numeric
  );

  const entry={
    expiresAt:now+30000,
    promise
  };

  overviewCacheV4817.set(numeric,entry);

  void promise.then(
    result=>{
      if(overviewCacheV4817.get(numeric)!==entry)
        return;

      entry.expiresAt=Date.now()+(
        result.found && result.verified
          ?10000
          :3000
      );
    },
    ()=>{
      if(overviewCacheV4817.get(numeric)===entry){
        overviewCacheV4817.delete(numeric);
      }
    }
  );

  return promise;
}

type Viewer = {
  id:string;
  role:string;
  allowedWorkspaces:string[];
  mode?:"ACTIVE"|"HISTORY";
  sharedDriverStatus?:boolean;
  packingWorkspaces?:string[];
};

export async function readOperationalOverviewV4816(
  viewer:Viewer
){
  // ALO_V4822_HISTORY
  const history=viewer.mode==="HISTORY";

  const admin=viewer.role==="ADMIN";
  const manager=viewer.role==="MANAGER";

  const workspaces=admin
    ? ["AARAU","OLTEN"]
    : viewer.allowedWorkspaces.filter(
        w=>w==="AARAU"||w==="OLTEN"
      );

  if(workspaces.length===0){
    return [];
  }

  const result=await db.query(`
    SELECT
      r.id AS request_id,
      r.workspace,
      r.status AS request_status,
      r.driver_user_id::text AS request_driver_id,
      r.created_at,

      feedback.rating AS driver_rating,
      feedback.service_rating,
      feedback.comment AS feedback_comment,
      feedback.updated_at AS feedback_updated_at,
      staff_driver.display_name AS driver_name,
      staff_packer.display_name AS pack_owner_name,
      r.updated_at,
      r.archived_at,
      r.road_distance_km,
      r.verified_subtotal_chf,
      r.quoted_delivery_fee_chf,

      p.phase AS payment_phase,
      p.payment_method,
      p.shopify_order_id,

      d.shopify_order_name,
      d.delivery_status,
      d.fulfillment_workspace AS delivery_workspace,
      d.assigned_driver_user_id::text AS driver_id,
      d.assigned_at,
      d.ready_for_pickup_at,
      d.picked_up_at,
      d.on_the_way_at,
      d.delivered_at,

      w.pack_status,
      w.claimed_by_staff_user_id::text AS pack_owner_id,
      w.packing_started_at,
      w.packed_at,

      pack.expected_quantity,
      pack.packed_quantity,
      pack.unavailable_quantity,

      COALESCE(p.match_count,0) AS payment_matches,
      COALESCE(d.match_count,0) AS delivery_matches,
      COALESCE(w.match_count,0) AS workflow_matches

    FROM public.alo_now_order_requests r

    LEFT JOIN LATERAL (
      SELECT
        pay.phase,
        pay.payment_method,
        pay.shopify_order_id,
        COUNT(*) OVER()::integer AS match_count
      FROM public.alo_now_payment_states pay
      WHERE pay.request_id=r.id
      LIMIT 1
    ) p ON TRUE

    LEFT JOIN LATERAL (
      SELECT
        delivery.*,
        COUNT(*) OVER()::integer AS match_count
      FROM public.alo_now_deliveries delivery
      WHERE delivery.shopify_order_id IN (
        regexp_replace(
          p.shopify_order_id,
          '^gid://shopify/Order/',
          ''
        ),
        'gid://shopify/Order/' ||
        regexp_replace(
          p.shopify_order_id,
          '^gid://shopify/Order/',
          ''
        )
      )
      LIMIT 1
    ) d ON TRUE

    LEFT JOIN LATERAL (
      SELECT
        workflow.*,
        COUNT(*) OVER()::integer AS match_count
      FROM public.order_fulfillment_workflow workflow
      WHERE workflow.shopify_order_id IN (
        regexp_replace(
          p.shopify_order_id,
          '^gid://shopify/Order/',
          ''
        ),
        'gid://shopify/Order/' ||
        regexp_replace(
          p.shopify_order_id,
          '^gid://shopify/Order/',
          ''
        )
      )
      LIMIT 1
    ) w ON TRUE

    LEFT JOIN LATERAL (
      SELECT
        SUM(item.expected_quantity)::integer
          AS expected_quantity,
        SUM(item.packed_quantity)::integer
          AS packed_quantity,
        SUM(item.unavailable_quantity)::integer
          AS unavailable_quantity
      FROM public.order_pack_items item
      WHERE item.shopify_order_id=w.shopify_order_id
    ) pack ON TRUE

    LEFT JOIN public.staff_users staff_driver
      ON staff_driver.id::text=
        COALESCE(
          d.assigned_driver_user_id::text,
          r.driver_user_id::text
        )

    LEFT JOIN public.staff_users staff_packer
      ON staff_packer.id::text=
        w.claimed_by_staff_user_id::text

    LEFT JOIN LATERAL (
      SELECT
        f.rating,
        f.service_rating,
        f.comment,
        f.updated_at
      FROM public.alo_now_driver_feedback f
      WHERE $4::boolean
        AND f.request_id=r.id
        AND f.delivery_id=d.id
        AND f.driver_user_id=
          d.assigned_driver_user_id
        AND f.shopify_order_id=d.shopify_order_id
      ORDER BY f.updated_at DESC
      LIMIT 1
    ) feedback ON TRUE

    WHERE r.workspace=ANY($1::text[])
      AND (
        $2::boolean
        OR (
          r.driver_user_id::text=$3
          AND (
            d.assigned_driver_user_id IS NULL
            OR d.assigned_driver_user_id::text=$3
          )
        )
        OR (
          $5::boolean
          AND NOT $4::boolean
          AND d.assigned_driver_user_id IS NOT NULL
          AND d.fulfillment_workspace=r.workspace
          AND p.match_count=1
          AND d.match_count=1
        )
      )
      AND (
        (
          $4::boolean=false
          AND r.archived_at IS NULL
          AND (
            d.delivery_status IS NULL
            OR d.delivery_status NOT IN (
              'DELIVERED','CANCELLED'
            )
          )
          AND r.status NOT IN (
            'CANCELLED','REJECTED','EXPIRED'
          )
        )
        OR
        (
          $4::boolean=true
          AND d.delivery_status='DELIVERED'
          AND d.delivered_at IS NOT NULL
          AND d.delivered_at>=
            NOW()-INTERVAL '30 days'
          AND d.assigned_driver_user_id
            IS NOT NULL
          AND d.fulfillment_workspace=r.workspace
          AND p.match_count=1
          AND d.match_count=1
          AND (
            $2::boolean
            OR d.assigned_driver_user_id::text=$3
          )
        )
      )

    ORDER BY
      CASE
        WHEN NOT $4::boolean
          AND (
            d.assigned_driver_user_id::text=$3
            OR r.driver_user_id::text=$3
          )
        THEN 0
        ELSE 1
      END,
      CASE
        WHEN $4::boolean
        THEN d.delivered_at
        ELSE r.created_at
      END DESC,
      r.id
    LIMIT 50

  `,[
    workspaces,
    admin||manager,
    viewer.id,
    history,
    viewer.sharedDriverStatus===true
  ]);

  const overview=[];

  for(const row of result.rows){

    const conflict=
      Number(row.payment_matches)>1 ||
      Number(row.delivery_matches)>1 ||
      Number(row.workflow_matches)>1 ||
      Boolean(
        row.delivery_workspace &&
        row.delivery_workspace!==row.workspace
      ) ||
      Boolean(
        row.request_driver_id &&
        row.driver_id &&
        row.request_driver_id!==row.driver_id
      );

    let evidence:string|undefined;
    let failed=false;
    let shopifyFinancialStatus:string|null=null;

    if(
      !history &&
      !conflict &&
      row.shopify_order_id &&
      row.payment_phase==="PAYMENT_CONFIRMED"
    ){
      try{
        const payment=
          await readOverviewPaymentV4817(
            String(row.shopify_order_id)
          );

        if(!payment.found){
          failed=true;
        }else{
          shopifyFinancialStatus=
            payment.shopifyFinancialStatus;

          evidence=payment.verified
            ?"ONLINE_PAYMENT_VERIFIED"
            :"NOT_VERIFIED";
        }
      }catch{
        failed=true;
      }
    }

    const operational=
      deriveOperationalStatusV4814({
        requestStatus:row.request_status,
        paymentPhase:row.payment_phase,
        paymentMethod:row.payment_method,
        paymentEvidence:evidence,
        paymentCheckFailed:failed,
        deliveryStatus:row.delivery_status,
        packStatus:row.pack_status,
        driverId:row.driver_id,
        packOwnerId:row.pack_owner_id,
        viewerId:viewer.id,
        archived:Boolean(row.archived_at),
        identityConflict:conflict
      });

    if(conflict && !admin && !manager){
      continue;
    }

    // ALO_V4824_SHARED_STATUS

    const ownOrder=
      !conflict &&
      String(
        row.driver_id ??
        row.request_driver_id ??
        ""
      )===viewer.id;

    const observerOnly=
      !admin && !manager && !ownOrder;

    if(observerOnly){

      if(
        history ||
        conflict ||
        viewer.sharedDriverStatus!==true ||
        !row.driver_id ||
        row.delivery_workspace!==row.workspace
      ){
        continue;
      }

      // Explicit allowlist.
      // Never spread the full database row.

      overview.push({
        requestId:"observer-"+createHash("sha256")
          .update(
            viewer.id+":"+String(row.request_id)
          )
          .digest("hex")
          .slice(0,24),
        orderId:null,
        orderName:null,
        workspace:row.workspace,

        observerOnly:true,

        driverId:null,
        driverName:row.driver_name??null,
        packOwnerName:null,

        stage:operational.stage,
        paymentStatus:operational.paymentStatus,
        paymentVerified:operational.verified,

        assignedToMe:false,
        mayRequestPacking:false,
        mayEditPackItems:false,

        packProgress:{
          expected:row.expected_quantity,
          packed:row.packed_quantity,
          unavailable:row.unavailable_quantity
        },

        history:false,
        feedback:null,
        identityConflict:false
      });

      continue;
    }

    overview.push({
      requestId:row.request_id,
      orderId:row.shopify_order_id,
      orderName:row.shopify_order_name,
      workspace:row.workspace,

      requestStatus:row.request_status,
      deliveryStatus:row.delivery_status,
      packStatus:row.pack_status,
      paymentPhase:row.payment_phase,
      shopifyFinancialStatus,

      driverId:row.driver_id ??
        row.request_driver_id,

      driverName:conflict
        ?null:row.driver_name,

      packOwnerName:conflict
        ?null:row.pack_owner_name,

      stage:history && !conflict
        ? "COMPLETED"
        : operational.stage,

      history,

      feedback:history && !conflict
        ?{
          driverRating:row.driver_rating??null,
          serviceRating:row.service_rating??null,
          comment:row.feedback_comment??null,
          updatedAt:row.feedback_updated_at??null
        }
        :null,
      paymentStatus:history
        ?"HISTORICAL"
        :operational.paymentStatus,
      paymentVerified:
        !history && operational.verified,

      // ALO_V4819B_PREPAYMENT_ASSIGNMENT
      assignedToMe:
        !conflict &&
        String(
          row.driver_id ??
          row.request_driver_id ??
          ""
        )===viewer.id,

      mayRequestPacking:
        !history &&
        viewer.packingWorkspaces?.includes(
          row.workspace
        )===true &&
        operational.mayRequestPacking,

      mayEditPackItems:
        !history &&
        viewer.packingWorkspaces?.includes(
          row.workspace
        )===true &&
        operational.mayEditPackItems,

      packProgress:{
        expected:row.expected_quantity,
        packed:row.packed_quantity,
        unavailable:row.unavailable_quantity
      },

      roadDistanceKm:
        row.road_distance_km===null
          ?null:Number(row.road_distance_km),

      subtotalCHF:row.verified_subtotal_chf,
      deliveryFeeCHF:row.quoted_delivery_fee_chf,

      timeline:{
        createdAt:row.created_at,
        assignedAt:row.assigned_at,
        packingStartedAt:row.packing_started_at,
        packedAt:row.packed_at,
        readyForPickupAt:row.ready_for_pickup_at,
        pickedUpAt:row.picked_up_at,
        onTheWayAt:row.on_the_way_at,
        deliveredAt:row.delivered_at
      },

      identityConflict:conflict

    });
  }

  return overview;
}
