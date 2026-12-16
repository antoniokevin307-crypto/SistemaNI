export interface OptimizedImageResult {
  blob: Blob;
  mimeType: string;
  extension: string;
  originalBytes: number;
  optimizedBytes: number;
}

export async function optimizeImageForDatabase(file: File, maxDimension = 1280, quality = 0.78): Promise<OptimizedImageResult> {
  const imageBitmap = await createImageBitmap(file);
  const ratio = Math.min(1, maxDimension / Math.max(imageBitmap.width, imageBitmap.height));
  const targetWidth = Math.max(1, Math.round(imageBitmap.width * ratio));
  const targetHeight = Math.max(1, Math.round(imageBitmap.height * ratio));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    imageBitmap.close();
    throw new Error("No se pudo inicializar el compresor de imágenes");
  }

  ctx.drawImage(imageBitmap, 0, 0, targetWidth, targetHeight);
  imageBitmap.close();

  const tryEncode = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob((blob) => resolve(blob), type, quality));

  let blob = await tryEncode("image/webp");
  let mimeType = "image/webp";
  let extension = "webp";

  if (!blob || blob.type !== "image/webp") {
    blob = await tryEncode("image/jpeg");
    mimeType = "image/jpeg";
    extension = "jpg";
  }

  if (!blob) {
    throw new Error("No se pudo comprimir la fotografía");
  }

  return {
    blob,
    mimeType,
    extension,
    originalBytes: file.size,
    optimizedBytes: blob.size,
  };
}
