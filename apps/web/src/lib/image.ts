import { MAX_IMAGE_PROOF_LENGTH } from '@leap/shared';

const MAX_SIDE = 1600;

/**
 * Downscales and re-encodes an image file as a JPEG data URL that fits the
 * server's proof size limit. Throws if the file isn't a readable image.
 */
export async function imageToProof(file: Blob): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('That file is not an image');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('Could not read that image');
  }

  let scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  try {
    for (let attempt = 0; attempt < 6; attempt++) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff'; // JPEG has no alpha: flatten transparent images onto white
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      if (dataUrl.length <= MAX_IMAGE_PROOF_LENGTH) return dataUrl;
      scale *= 0.7;
    }
  } finally {
    bitmap.close();
  }
  throw new Error('Image is too large');
}
