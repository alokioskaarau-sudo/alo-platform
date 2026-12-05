import sharp from "sharp";

export async function createDocumentationImageV4509(
  input: Buffer
): Promise<Buffer> {

  if (
    !Buffer.isBuffer(input) ||
    input.length === 0 ||
    input.length > 10 * 1024 * 1024
  ) {
    throw new Error("INVALID_DOCUMENTATION_IMAGE");
  }

  const source = sharp(input, {
    limitInputPixels: 16000000,
    failOn: "error"
  });

  const metadata = await source.metadata();

  if (
    !metadata.width ||
    !metadata.height ||
    (metadata.pages ?? 1) !== 1 ||
    !["jpeg", "png", "webp"].includes(
      metadata.format ?? ""
    )
  ) {
    throw new Error("INVALID_IMAGE_FORMAT");
  }

  const output = await source
    .rotate()
    .toColourspace("srgb")
    .ensureAlpha()
    .resize(960, 960, {
      fit: "inside",
      withoutEnlargement: true
    })
    .png()
    .toBuffer();

  const size = await sharp(output).metadata();

  if (!size.width || !size.height) {
    throw new Error("INVALID_IMAGE_DIMENSIONS");
  }

  const result = await sharp({
    create: {
      width: 1024,
      height: 1024,
      channels: 4,
      background: {
        r: 0,
        g: 0,
        b: 0,
        alpha: 0
      }
    }
  })
    .composite([{
      input: output,
      gravity: "centre"
    }])
    .png()
    .toBuffer();

  return result;
}
