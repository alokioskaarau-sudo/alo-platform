import type {

  ShopifyRow,

  CoreRow

} from "./catalogAgent.adapter.js";

import {

  evaluateCorrection,

  isAloMysteryBox,

  mysteryBoxSize,

  mysteryBoxType,

  type CatalogMemory

} from "./catalogAgent.correction.js";

function idKey(value: string): string {

  return String(value ?? "")
    .split("/")
    .pop() ?? "";

}

function specialReviewRequired(
  product: ShopifyRow
): boolean {

  const text = [

    product.title,

    product.handle,

    product.productType,

    product.description ?? "",

    ...(product.tags ?? [])

  ].join(" ");

  return (

    /\b(?:nikotin|nicotine|tabak|tobacco|cbd|thc|cannabis|alkoholhaltig|alcoholic|vodka|whisky|whiskey|vape|snus|terea|energy|mate|mystery|bundle)\b/i
      .test(text)

    ||

    /ohne[- ]landessprache|ohne[- ]etikett|ohne[- ]sticker|missing label|not for sale|nicht zum verkauf/i
      .test(text)

  );

}

export function analyzeCatalogMemory(

  shopify: ShopifyRow[],

  core: CoreRow[],

  memory: CatalogMemory[]

) {

  const lookup = new Map(
    shopify.map(p => [p.id,p])
  );

  const coreLookup =
    new Map<string,CoreRow[]>();

  for(const row of core){

    const key=idKey(
      row.shopify_product_id
    );

    if(!key)continue;

    const entries=
      coreLookup.get(key) ?? [];

    entries.push(row);

    coreLookup.set(key,entries);

  }

  const decisions = memory.map(m => {

    const p=lookup.get(
      m.shopifyProductId
    );

    if(!p){

      return {

        id:m.shopifyProductId,

        title:m.productTitle,

        state:"PRODUCT_NOT_FOUND",

        proposed:null,

        automaticWriteAllowed:false

      };

    }

    const links=coreLookup.get(
      idKey(p.id)
    ) ?? [];

    const reviewed=

      links.length===1 &&

      links[0].age_requirement==="NONE" &&

      Boolean(
        links[0].age_requirement_reviewed_at
      );

    const eligible=

      reviewed &&

      p.age?.value==="NONE" &&

      p.status==="ACTIVE" &&

      p.publishedOnPublication===true &&

      Boolean(p.featuredImage) &&

      !specialReviewRequired(p);

    return evaluateCorrection({

      id:p.id,

      title:p.title,

      productType:p.productType,

      vendor:p.vendor,

      subcategory:p.subcategory?.value,

      ageRequirement:p.age?.value ?? null,

      ageReviewed:reviewed,

      active:p.status==="ACTIVE",

      published:p.publishedOnPublication,

      inventory:p.totalInventory,

      collections:p.collections.nodes.map(
        c=>c.handle
      ),

      distributionBlocked:!eligible

    },m,{

      // No fresh digest evidence is claimed.

      compareDigest:null,

      metafieldUpdatedAt:null,

      collectionsComplete:
        !p.collections.pageInfo.hasNextPage,

      ownershipProven:false,

      eligibilityVerified:eligible

    });

  });

  const counts:Record<string,number>={};

  for(const decision of decisions){

    counts[decision.state]=

      (counts[decision.state]??0)+1;

  }

  const corrections=decisions.filter(

    d=>d.state==="CORRECTION_REVIEW_REQUIRED"

  );

  const mystery=shopify.filter(

    p=>isAloMysteryBox(p.title)

  ).map(p=>{

    const links=coreLookup.get(
      idKey(p.id)
    )??[];

    const collections=
      p.collections.nodes.map(c=>c.handle);

    const issues:string[]=[];

    if(

      p.age?.value!=="NONE" ||

      links.length!==1 ||

      links[0]?.age_requirement!=="NONE" ||

      !links[0]?.age_requirement_reviewed_at

    ){

      issues.push("AGE_REVIEW_REQUIRED");

    }

    if(p.status!=="ACTIVE"){

      issues.push("INACTIVE");

    }

    if(!p.publishedOnPublication){

      issues.push("NOT_PUBLIC");

    }

    if(!p.featuredImage){

      issues.push("IMAGE_MISSING");

    }

    if(p.collections.pageInfo.hasNextPage){

      issues.push("COLLECTIONS_INCOMPLETE");

    }

    if(!collections.includes("mystery-box")){

      issues.push("MYSTERY_COLLECTION_MISSING");

    }

    // Box contents require a separate review.
    // A title or NONE value alone is insufficient.

    issues.push("BOX_CONTENT_REVIEW_REQUIRED");

    return {

      id:p.id,

      title:p.title,

      type:mysteryBoxType(p.title),

      size:mysteryBoxSize(p.title),

      inventory:p.totalInventory,

      age:p.age?.value??null,

      collections,

      issues,

      automaticWriteAllowed:false

    };

  });

  return {

    version:"V4733D",

    memoryRows:memory.length,

    counts,

    corrections,

    mystery,

    automaticWritesAllowed:0,

    decisions

  };

}
