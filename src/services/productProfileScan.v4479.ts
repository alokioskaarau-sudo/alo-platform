import {
  validateProductProfileV4478,
  PRODUCT_PROFILES_V4478
} from "./productProfiles.v4478.js";

// ALO_V4479_PROFILE_SCAN
// Untrusted AI observation, never a sales authorization.

const nullableNumber={
  type:["number","null"]
};

const nullableString={
  type:["string","null"]
};

export const profileCandidateSchemaV4479={

  anyOf:[

    {type:"null"},

    {
      type:"object",
      additionalProperties:false,

      required:[
        "profile",
        "volumeMl",
        "weightG",
        "flavor",
        "caffeineMg100ml",
        "sugarG100ml",
        "material",
        "dimensions",
        "bundleContents"
      ],

      properties:{

        profile:{
          type:"string",
          enum:[...PRODUCT_PROFILES_V4478]
        },

        volumeMl:nullableNumber,

        weightG:nullableNumber,

        flavor:nullableString,

        caffeineMg100ml:nullableNumber,

        sugarG100ml:nullableNumber,

        material:nullableString,

        dimensions:nullableString,

        bundleContents:{

          type:"array",

          items:{

            type:"object",

            additionalProperties:false,

            required:[
              "name",
              "quantity",
              "volumeMl",
              "weightG"
            ],

            properties:{

              name:{type:"string"},

              quantity:{type:"integer"},

              volumeMl:nullableNumber,

              weightG:nullableNumber

            }

          }

        }

      }

    }

  ]

};

export function normalizeProfileCandidateV4479(
  input:unknown
){

  if(input===null || input===undefined){
    return null;
  }

  if(
    typeof input!=="object" ||
    Array.isArray(input)
  ){
    throw new Error("PROFILE_CANDIDATE_INVALID");
  }

  const raw=input as Record<string,unknown>;

  if(!Array.isArray(raw.bundleContents)){
    throw new Error("PROFILE_BUNDLE_INVALID");
  }

  // Use V4478 only for structural validation.
  // Its ordinary-item field is not treated as
  // evidence of the actual legal classification.

  const checked=validateProductProfileV4478({

    ...raw,

    bundleContents:raw.bundleContents.map(item=>{

      if(
        !item ||
        typeof item!=="object" ||
        Array.isArray(item)
      ){
        throw new Error("PROFILE_ITEM_INVALID");
      }

      return {
        ...item,
        ageRequirement:"NONE"
      };

    })

  });

  return {

    ...checked,

    bundleContents:checked.bundleContents.map(item=>({

      name:item.name,

      quantity:item.quantity,

      volumeMl:item.volumeMl,

      weightG:item.weightG,

      ageRequirement:null

    })),

    source:"PHOTO_AI" as const,

    reviewStatus:"UNREVIEWED" as const,

    requiresHumanReview:true as const,

    ageClassificationVerified:false as const,

    publicationAuthorized:false as const

  };

}
