// ALO_V4478_PRODUCT_PROFILES
// Structured information for ordinary merchandise.
// No publication or age authorization.

export const PRODUCT_PROFILES_V4478=[
  "FOOD",
  "SOFT_DRINK",
  "ENERGY_DRINK",
  "PARTY_SET",
  "ACCESSORY",
  "OTHER"
] as const;

export type ProductProfileV4478=
  typeof PRODUCT_PROFILES_V4478[number];

export type BundleItemV4478={
  name:string;
  quantity:number;
  volumeMl:number|null;
  weightG:number|null;
  ageRequirement:"NONE";
};

function numberOrNull(
  value:unknown,
  max:number
):number|null{

  if(value==null)return null;

  if(
    typeof value!=="number" ||
    !Number.isFinite(value) ||
    value<0 ||
    value>max
  ){
    throw new Error(
      "PRODUCT_NUMBER_INVALID"
    );
  }

  return value;

}

function textOrNull(
  value:unknown,
  max=250
):string|null{

  if(value==null)return null;

  if(
    typeof value!=="string" ||
    value.length>max ||
    /[\u0000-\u001f<>]/.test(value)
  ){
    throw new Error(
      "PRODUCT_TEXT_INVALID"
    );
  }

  return value.trim() || null;

}

export function validateProductProfileV4478(
  input:unknown
){

  if(
    !input ||
    typeof input!=="object" ||
    Array.isArray(input)
  ){
    throw new Error(
      "PRODUCT_PROFILE_INVALID"
    );
  }

  const raw=input as Record<string,unknown>;

  if(
    !PRODUCT_PROFILES_V4478.includes(
      raw.profile as ProductProfileV4478
    )
  ){
    throw new Error(
      "PRODUCT_PROFILE_UNKNOWN"
    );
  }

  const profile=
    raw.profile as ProductProfileV4478;

  const rawItems=raw.bundleContents ?? [];

  if(
    !Array.isArray(rawItems) ||
    rawItems.length>50
  ){
    throw new Error(
      "BUNDLE_CONTENTS_INVALID"
    );
  }

  if(
    profile==="PARTY_SET" &&
    rawItems.length===0
  ){
    throw new Error(
      "BUNDLE_CONTENTS_REQUIRED"
    );
  }

  if(
    profile!=="PARTY_SET" &&
    rawItems.length!==0
  ){
    throw new Error(
      "UNEXPECTED_BUNDLE_CONTENTS"
    );
  }

  const bundleContents:BundleItemV4478[]=
    rawItems.map(item=>{

      if(
        !item ||
        typeof item!=="object" ||
        Array.isArray(item)
      ){
        throw new Error(
          "BUNDLE_ITEM_INVALID"
        );
      }

      const name=textOrNull(item.name);

      if(!name){
        throw new Error(
          "BUNDLE_ITEM_NAME_REQUIRED"
        );
      }

      if(
        !Number.isSafeInteger(item.quantity) ||
        item.quantity<1 ||
        item.quantity>100
      ){
        throw new Error(
          "BUNDLE_QUANTITY_INVALID"
        );
      }

      if(item.ageRequirement!=="NONE"){
        throw new Error(
          "BUNDLE_REQUIRES_COMPLIANCE_REVIEW"
        );
      }

      return {
        name,
        quantity:item.quantity,

        volumeMl:numberOrNull(
          item.volumeMl,100000
        ),

        weightG:numberOrNull(
          item.weightG,100000
        ),

        ageRequirement:"NONE"
      };

    });

  const bundleItemCount=
    bundleContents.reduce(
      (sum,item)=>sum+item.quantity,
      0
    );

  if(bundleItemCount>500){
    throw new Error(
      "BUNDLE_ITEM_LIMIT_EXCEEDED"
    );
  }

  const knownBundleVolumeMl=
    bundleContents.reduce(
      (sum,item)=>
        sum+
        (item.volumeMl??0)*item.quantity,
      0
    );

  const knownBundleWeightG=
    bundleContents.reduce(
      (sum,item)=>
        sum+
        (item.weightG??0)*item.quantity,
      0
    );

  return {

    schemaVersion:1,

    profile,

    volumeMl:numberOrNull(
      raw.volumeMl,100000
    ),

    weightG:numberOrNull(
      raw.weightG,100000
    ),

    flavor:textOrNull(raw.flavor),

    caffeineMg100ml:numberOrNull(
      raw.caffeineMg100ml,1000
    ),

    sugarG100ml:numberOrNull(
      raw.sugarG100ml,100
    ),

    material:textOrNull(raw.material),

    dimensions:textOrNull(raw.dimensions),

    bundleContents,

    bundleItemCount,

    knownBundleVolumeMl,

    knownBundleWeightG,

    requiresHumanReview:true as const,

    publicationAuthorized:false as const,

    ageClassificationVerified:false as const

  };

}
