import {
  intelligentClassification,
  intelligentBrand,
  intelligentFacets
} from "./catalogAgent.intelligence.js";

// ALO_V4729_ADAPTER

import {
  analyzeCatalogProduct,
  type CatalogProduct
} from "./catalogAgent.engine.js";

export type CoreRow = {
  id: string;
  shopify_product_id: string;
  age_requirement: string | null;
  age_requirement_reviewed_at: string | null;
};

export type ShopifyRow = {
  id: string;
  title: string;
  handle: string;
  vendor: string;
  productType: string;
  status: string;
  totalInventory: number;
  onlineStoreUrl?: string | null;
  updatedAt: string;
  description?: string;
  tags?: string[];
  featuredImage?: {url: string} | null;
  age?: {value: string} | null;
  subcategory?: {value: string} | null;
  publishedOnPublication: boolean;
  collections: {
    nodes: {handle: string}[];
    pageInfo: {hasNextPage: boolean};
  };
};

function idKey(value: string): string {

  return String(value ?? "")
    .split("/")
    .pop() ?? "";

}

export function analyzeLiveCatalog(
  shopify: ShopifyRow[],
  core: CoreRow[]
) {

  const lookup=new Map<string,CoreRow[]>();

  for(const row of core){

    const key=idKey(row.shopify_product_id);

    if(!key)continue;

    const list=lookup.get(key)??[];

    list.push(row);

    lookup.set(key,list);

  }

  const decisions=shopify.map(p=>{

    const links=lookup.get(idKey(p.id))??[];

    const row=links.length===1
      ?links[0]
      :null;

    const issues:string[]=[];

    if(!links.length){
      issues.push("CORE_LINK_MISSING");
    }

    if(links.length>1){
      issues.push("CORE_LINK_DUPLICATE");
    }

    if(!p.age?.value){
      issues.push("SHOPIFY_AGE_MISSING");
    }

    if(
      row&&
      row.age_requirement!==p.age?.value
    ){
      issues.push("AGE_CLASSIFICATION_CONFLICT");
    }

    if(!row?.age_requirement_reviewed_at){
      issues.push("CORE_REVIEW_MISSING");
    }

    if(p.collections.pageInfo.hasNextPage){
      issues.push("COLLECTIONS_INCOMPLETE");
    }

    if(!p.featuredImage){
      issues.push("IMAGE_MISSING");
    }

    const text=[
      p.title,
      p.productType,
      p.description??"",
      ...(p.tags??[])
    ].join(" ");

    const labelingIssue=
      /ohne landessprache|ohne etikett|missing label|not for sale|nicht zum verkauf/i
      .test(text);

    if(labelingIssue){
      issues.push("LABEL_REVIEW_REQUIRED");
    }

    const distributionBlocked=
      issues.length>0;

    const product:CatalogProduct={

      id:p.id,

      title:p.title,

      productType:p.productType,

      vendor:p.vendor,

      subcategory:p.subcategory?.value,

      ageRequirement:p.age?.value??null,

      ageReviewed:Boolean(
        row?.age_requirement_reviewed_at
      ),

      active:p.status==="ACTIVE",

      published:
        p.publishedOnPublication===true,

      inventory:p.totalInventory,

      collections:p.collections.nodes.map(
        c=>c.handle
      ),

      distributionBlocked

    };

    const originalDecision=
      analyzeCatalogProduct(product);

    const classification=
      intelligentClassification(product);

    const actions:string[]=[];

    const eligible=
      product.active &&
      product.published &&
      product.ageRequirement==="NONE" &&
      product.ageReviewed===true &&
      !product.distributionBlocked &&
      issues.length===0;

    let state:string=originalDecision.state;

    if(eligible){

      if(!classification){

        state="REVIEW_REQUIRED";

      }else{

        if(!product.collections.includes(
          classification.collection
        )){
          actions.push("ADD_COLLECTION");
        }

        if(!product.subcategory?.trim()){
          actions.push("SET_SUBCATEGORY");
        }

        state=actions.includes("ADD_COLLECTION")
          ?"MISSING_COLLECTION"
          :actions.includes("SET_SUBCATEGORY")
            ?"MISSING_SUBCATEGORY"
            :product.inventory>0
              ?"READY":"OUT_OF_STOCK";

      }

    }

    const decision={
      ...originalDecision,
      classification,
      brand:intelligentBrand(
        product.title,
        product.vendor??""
      ),
      facets:intelligentFacets(
        product.title,classification
      ),
      state,
      actions
    };

    return {

      ...decision,

      handle:p.handle,

      productType:p.productType,

      currentSubcategory:
        p.subcategory?.value??null,

      shopifyStatus:p.status,

      published:p.publishedOnPublication,

      age:p.age?.value??null,

      coreId:row?.id??null,

      reviewedAt:
        row?.age_requirement_reviewed_at??null,

      collections:product.collections,

      updatedAt:p.updatedAt,

      issues,

      priority:
        p.totalInventory>0?100:0

    };

  });

  decisions.sort(
    (a,b)=>
      b.priority-a.priority||
      a.title.localeCompare(b.title)||
      a.id.localeCompare(b.id)
  );

  const counts:Record<string,number>={};

  const categories:Record<string,number>={};

  const issues:Record<string,number>={};

  for(const d of decisions){

    counts[d.state]=(counts[d.state]??0)+1;

    const category=
      d.classification?.category??"REVIEW";

    categories[category]=
      (categories[category]??0)+1;

    for(const issue of d.issues){

      issues[issue]=(issues[issue]??0)+1;

    }

  }

  const proposals=decisions.filter(
    d=>d.actions.length>0&&d.issues.length===0
  );

  const stockPriority=proposals.filter(
    d=>d.inventory>0
  );

  return {

    version:"V4729A",

    generatedAt:new Date().toISOString(),

    total:decisions.length,

    counts,

    categories,

    issues,

    proposals,

    stockPriority,

    decisions

  };

}
