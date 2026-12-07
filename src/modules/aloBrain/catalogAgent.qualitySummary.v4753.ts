export function summarizeCatalogQualityV4753(
  rows:ReadonlyArray<{
    id:string;
    issues?:readonly string[];
    categoryQuality?:{
      issues?:readonly string[];
      structuralReviewRequired?:boolean;
    };
  }>
){

  const identities=new Set<string>();

  const issueCounts:Record<string,number>={};

  let complete=0;
  let review=0;
  let unknown=0;

  for(const row of rows){

    const id=String(row.id??"").trim();

    if(!id || identities.has(id)){
      throw Error("INVALID_CATALOG_IDENTITY");
    }

    identities.add(id);

    const quality=row.categoryQuality;

    if(
      !quality ||
      !Array.isArray(quality.issues) ||
      typeof quality.structuralReviewRequired
        !=="boolean"
    ){
      unknown++;
      continue;
    }

    const issues=new Set(quality.issues);

    if(
      quality.structuralReviewRequired
        !==(issues.size>0)
    ){
      unknown++;
      continue;
    }

    if(issues.size===0){
      complete++;
    }else{
      review++;
    }

    for(const issue of issues){
      issueCounts[issue]=
        (issueCounts[issue]??0)+1;
    }
  }

  return {
    version:"V4753",
    total:rows.length,
    complete,
    review,
    unknown,
    issueCounts,
    readOnly:true,
    automaticWriteAllowed:false
  };
}
