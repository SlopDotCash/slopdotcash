// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
const accepted = new Set(["image/png", "image/jpeg", "image/webp"]);
const side = 128;

// A detailed image can still encode past the caller's length limit at the
// first quality, so keep stepping quality and then size down until it fits
// instead of handing back an image the caller must refuse.
const attempts: ReadonlyArray<{ readonly side: number; readonly quality: number }> = [
  { side, quality: 0.8 },
  { side, quality: 0.5 },
  { side, quality: 0.3 },
  { side: 96, quality: 0.5 },
  { side: 64, quality: 0.5 },
  { side: 48, quality: 0.4 },
];

/** @throws {Error} */
export async function squareImage(file: Blob, maxLength: number): Promise<string> {
  if (!accepted.has(file.type)) throw new Error("Choose a PNG, JPEG or WebP image.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image processing is unavailable.");
    const crop = Math.min(bitmap.width, bitmap.height);
    let format: "image/webp" | "image/jpeg" | undefined;
    let image = "";
    for (const attempt of attempts) {
      canvas.width = attempt.side;
      canvas.height = attempt.side;
      context.drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, attempt.side, attempt.side);
      if (format === undefined) {
        const webp = canvas.toDataURL("image/webp", attempt.quality);
        format = webp.startsWith("data:image/webp;") ? "image/webp" : "image/jpeg";
        image = format === "image/webp" ? webp : canvas.toDataURL(format, attempt.quality);
      } else {
        image = canvas.toDataURL(format, attempt.quality);
      }
      if (image.length <= maxLength) return image;
    }
    return image;
  } finally {
    bitmap.close();
  }
}
