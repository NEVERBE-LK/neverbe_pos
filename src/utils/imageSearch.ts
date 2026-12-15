/**
 * Normalizes any browser-decodable image (JPEG, PNG, WebP, AVIF, HEIC on supported OSes,
 * screenshots, or webcam snaps) to a compact max-384px JPEG blob via HTMLCanvasElement.
 * Ensures the Go backend CV engine receives a fast, consistent JPEG payload.
 */
export async function normalizeImageForSearch(fileOrBlob: Blob): Promise<Blob> {
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") {
    return fileOrBlob;
  }

  const maxDim = 384;
  try {
    const bitmap = await createImageBitmap(fileOrBlob);
    try {
      const scale = Math.min(1, maxDim / Math.max(bitmap.width || 1, bitmap.height || 1));
      const targetW = Math.max(1, Math.round(bitmap.width * scale));
      const targetH = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return fileOrBlob;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);

      const encoded = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.85)
      );
      return encoded && encoded.size > 0 ? encoded : fileOrBlob;
    } finally {
      bitmap.close();
    }
  } catch {
    return fileOrBlob;
  }
}
