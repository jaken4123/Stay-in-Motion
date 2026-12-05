// Prepares a run photo on the phone before it is uploaded.
//
// The image is redrawn onto a canvas and saved as a brand-new JPEG. A canvas
// export carries only pixels, so EXIF metadata — GPS location, camera serial,
// original timestamps — is never uploaded. The phone's rotation flag is applied
// first so the picture still looks the right way up.

export const MAX_EDGE = 1600;
export const MAX_INPUT_BYTES = 40 * 1024 * 1024;

export type PreparedPhoto = { blob: Blob; width: number; height: number };

export function fitWithin(w: number, h: number, max = MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("decode")); };
    img.src = url;
  });
}

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const looksLikeImage = file.type.startsWith("image/") || /\.(jpe?g|png|heic|heif|webp)$/i.test(file.name);
  if (!looksLikeImage) throw new Error("That file isn't a photo.");
  if (file.size > MAX_INPUT_BYTES) throw new Error("That photo is too large (40 MB max).");

  let src: ImageBitmap | HTMLImageElement;
  try {
    src = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    try {
      src = await loadImage(file); // browsers apply the EXIF rotation to <img> by default
    } catch {
      throw new Error("Couldn't open that photo. Try a different one.");
    }
  }
  const { width, height } = fitWithin(src.width, src.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't process that photo.");
  ctx.drawImage(src, 0, 0, width, height);
  if ("close" in src) src.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("Couldn't process that photo.");
  return { blob, width, height };
}
