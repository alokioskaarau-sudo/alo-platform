import sharp from "sharp";

export async function validateProductCutoutV4477(
  input:Buffer,
  requireSquare=false
){

  if(
    !Buffer.isBuffer(input) ||
    input.length===0 ||
    input.length>16*1024*1024
  ){
    throw new Error("PRODUCT_IMAGE_SIZE_INVALID");
  }

  const image=sharp(input,{
    limitInputPixels:16000000,
    failOn:"error"
  });

  const meta=await image.metadata();

  if(
    meta.format!=="png" ||
    meta.hasAlpha!==true ||
    !meta.width ||
    !meta.height ||
    meta.width<100 ||
    meta.height<100 ||
    (meta.pages??1)!==1
  ){
    throw new Error("PRODUCT_IMAGE_FORMAT_INVALID");
  }

  if(
    requireSquare &&
    (meta.width!==1024 || meta.height!==1024)
  ){
    throw new Error("PRODUCT_IMAGE_DIMENSIONS_INVALID");
  }

  const {data,info}=await image
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({resolveWithObject:true});

  if(info.channels!==4){
    throw new Error("PRODUCT_IMAGE_ALPHA_INVALID");
  }

  let transparent=0;
  let opaque=0;

  for(let i=3;i<data.length;i+=4){

    if(data[i]<=10)transparent++;
    if(data[i]>=245)opaque++;

  }

  const pixels=info.width*info.height;

  if(transparent/pixels<0.005){
    throw new Error("PRODUCT_BACKGROUND_NOT_TRANSPARENT");
  }

  if(opaque/pixels<0.02){
    throw new Error("PRODUCT_FOREGROUND_MISSING");
  }

  return {
    width:info.width,
    height:info.height,
    transparentRatio:transparent/pixels,
    opaqueRatio:opaque/pixels
  };

}
