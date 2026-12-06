/**
 * MatrixVision Image Codec Utility
 * Isolated boundary around Jimp for decoding uploaded binary buffers into
 * 2D Float32Array R, G, B matrices (capped at max 220px for <150ms processing)
 * and re-encoding processed R, G, B matrices into Base64 PNG strings.
 */

import crypto from 'node:crypto';
import { Jimp, JimpMime } from 'jimp';
import { sliceTensorChannels } from '../math_engine/tensorRepresentation.js';

const decodedMatrixCache = new Map();
const MAX_CACHE_ENTRIES = 12;

/**
 * Decodes an uploaded image Buffer into scaled 2D Float32Array R, G, B matrices.
 * Caches decoded matrices by SHA-256 buffer digest so repeated interactive
 * drags and slider scrubs run exclusively in math_engine (< 100ms).
 */
export async function imageBufferToMatrices(buffer, maxDimension = 220) {
  if (!buffer || buffer.length === 0) {
    const err = new Error('Uploaded image buffer is empty.');
    err.statusCode = 400;
    throw err;
  }

  const hash = crypto.createHash('sha256').update(buffer).digest('hex');
  const cacheKey = `${hash}:${maxDimension}`;

  if (decodedMatrixCache.has(cacheKey)) {
    return decodedMatrixCache.get(cacheKey);
  }

  const image = await Jimp.fromBuffer(buffer);
  const originalWidth = image.bitmap.width;
  const originalHeight = image.bitmap.height;

  if (Math.max(originalWidth, originalHeight) > maxDimension) {
    image.scaleToFit({ w: maxDimension, h: maxDimension });
  }

  const { width, height, data } = image.bitmap;
  const tensor = sliceTensorChannels(data, width, height);

  const result = {
    ...tensor,
    originalWidth,
    originalHeight,
    originalBufferBytes: buffer.length,
  };

  if (decodedMatrixCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = decodedMatrixCache.keys().next().value;
    decodedMatrixCache.delete(oldestKey);
  }
  decodedMatrixCache.set(cacheKey, result);

  return result;
}

/**
 * Packs 2D Float32Array R, G, B channel matrices into a PNG Base64 data URI.
 */
export async function matricesToBase64Png({ width, height, R, G, B }) {
  const totalPixels = width * height;
  const rgba = Buffer.allocUnsafe(totalPixels * 4);

  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const r = R[i];
    const g = G[i];
    const b = B[i];

    rgba[p] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
    rgba[p + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
    rgba[p + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
    rgba[p + 3] = 255;
  }

  const outImage = Jimp.fromBitmap({ width, height, data: rgba });
  return outImage.getBase64(JimpMime.png);
}
