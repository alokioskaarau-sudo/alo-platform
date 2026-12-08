
// ALO NOW V4836D
// Pure classification. No payment authority.

export function classifyTipOrderV4836(
  attributes:unknown
):{
  kind:"NORMAL"|"TIP"|"REVIEW";
  reference:string|null;
}{

  if(!Array.isArray(attributes)){
    return {kind:"NORMAL",reference:null};
  }

  const matches=attributes.filter(value=>{

    if(!value || typeof value!=="object"){
      return false;
    }

    return value.name==="alo_now_tip_reference" ||
           value.key==="alo_now_tip_reference";
  });

  if(matches.length===0){
    return {kind:"NORMAL",reference:null};
  }

  if(matches.length!==1){
    return {kind:"REVIEW",reference:null};
  }

  const reference=matches[0].value;

  if(
    typeof reference!=="string" ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
      .test(reference)
  ){
    return {kind:"REVIEW",reference:null};
  }

  return {
    kind:"TIP",
    reference:reference.toLowerCase()
  };
}
