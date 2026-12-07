import {
  analyzeLiveCatalog,
  type ShopifyRow,
  type CoreRow
} from "./catalogAgent.adapter.js";

export const MANAGED_COLLECTIONS=new Set([
  "drinks",
  "snacks-1",
  "sweets-candys",
  "alo-builder-schokolade",
  "alo-builder-riegel"
]);

export function buildCategoryPlan(
  shopify:ShopifyRow[],
  core:CoreRow[]
){

  const report=analyzeLiveCatalog(shopify,core);

  const operations=report.proposals
    .filter(d=>

      d.age==="NONE" &&

      Boolean(d.reviewedAt) &&

      d.shopifyStatus==="ACTIVE" &&

      d.published===true &&

      d.issues.length===0 &&

      d.classification!==null &&

      MANAGED_COLLECTIONS.has(
        d.classification.collection
      )

    )
    .map(d=>({

      id:d.id,

      title:d.title,

      coreId:d.coreId,

      productType:d.productType,

      expectedUpdatedAt:d.updatedAt,

      expectedSubcategory:d.currentSubcategory,

      collection:d.classification!.collection,

      subcategory:d.classification!.subcategory,

      inventory:d.inventory,

      actions:d.actions.filter(a=>

        a==="ADD_COLLECTION" ||
        a==="SET_SUBCATEGORY"

      )

    }))
    .filter(d=>d.actions.length>0)
    .sort((a,b)=>

      Number(b.inventory>0)-
      Number(a.inventory>0)||

      a.title.localeCompare(b.title)

    );

  return {

    version:"V4731A",

    generatedAt:new Date().toISOString(),

    total:report.total,

    counts:report.counts,

    categories:report.categories,

    operations,

    stockPriority:operations.filter(
      d=>d.inventory>0
    ),

    excluded:report.decisions.filter(
      d=>d.issues.length>0 ||
         d.age!=="NONE" ||
         !d.published ||
         !d.classification
    )

  };

}
