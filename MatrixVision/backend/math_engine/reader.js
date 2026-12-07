/**
 * MatrixVision Stage 1: READ (reader.js)
 * Decodes uploaded buffers using Sharp into normalized Float32Array / Uint8ClampedArray
 * RGB pixel matrices and extracts accurate original image metadata.
 */

import sharp from 'sharp';

export function clampByte(value) {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

export function formatBytesLabel(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Decodes an uploaded image buffer into separated R, G, B Float32Array planes.
 */
export async function readImageBuffer(buffer, options = {}) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error('No image data received. Please upload a valid PNG, JPEG, or WebP file.');
    err.statusCode = 400;
    throw err;
  }

  const maxDim = Math.max(64, Math.min(3840, Number(options.maxDim ?? 1440)));

  let metadata;
  try {
    metadata = await sharp(buffer, { failOn: 'error' }).metadata();
  } catch {
    const err = new Error(
      'Unsupported or corrupted file format. Please upload a valid PNG, JPEG, WebP, or TIFF image.'
    );
    err.statusCode = 400;
    throw err;
  }

  if (!metadata?.width || !metadata?.height) {
    const err = new Error('Uploaded file does not contain valid image dimensions.');
    err.statusCode = 400;
    throw err;
  }

  const orientationSwapped = metadata.orientation >= 5 && metadata.orientation <= 8;
  const originalWidth = orientationSwapped ? metadata.height : metadata.width;
  const originalHeight = orientationSwapped ? metadata.width : metadata.height;

  const explicitW = Number(options.targetWidth);
  const explicitH = Number(options.targetHeight);
  const explicitScale = Number(options.scale);

  const resizeOpts = {
    fit: 'inside',
    withoutEnlargement: true,
  };

  if (Number.isFinite(explicitW) && explicitW >= 32 && Number.isFinite(explicitH) && explicitH >= 32) {
    resizeOpts.width = Math.min(3840, Math.round(explicitW));
    resizeOpts.height = Math.min(3840, Math.round(explicitH));
    resizeOpts.fit = options.exactDimensions ? 'fill' : 'inside';
    resizeOpts.withoutEnlargement = false;
  } else if (Number.isFinite(explicitW) && explicitW >= 32) {
    resizeOpts.width = Math.min(3840, Math.round(explicitW));
    resizeOpts.withoutEnlargement = false;
  } else if (Number.isFinite(explicitH) && explicitH >= 32) {
    resizeOpts.height = Math.min(3840, Math.round(explicitH));
    resizeOpts.withoutEnlargement = false;
  } else if (Number.isFinite(explicitScale) && explicitScale > 0 && explicitScale <= 3.0) {
    if (explicitScale > 1.0) {
      resizeOpts.width = Math.min(3840, Math.round(originalWidth * explicitScale));
      resizeOpts.height = Math.min(3840, Math.round(originalHeight * explicitScale));
      resizeOpts.withoutEnlargement = false;
    } else {
      const cappedMax = Math.max(maxDim, 1440);
      const baseRatio = Math.min(1, cappedMax / Math.max(originalWidth, originalHeight));
      const effectiveScale = explicitScale * baseRatio;
      resizeOpts.width = Math.max(48, Math.round(originalWidth * effectiveScale));
      resizeOpts.height = Math.max(48, Math.round(originalHeight * effectiveScale));
    }
  } else {
    resizeOpts.width = maxDim;
    resizeOpts.height = maxDim;
  }

  const { data, info } = await sharp(buffer, { failOn: 'error' })
    .rotate()
    .resize(resizeOpts)
    .removeAlpha()
    .toColorspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const pixelCount = width * height;

  const R = new Float32Array(pixelCount);
  const G = new Float32Array(pixelCount);
  const B = new Float32Array(pixelCount);

  for (let i = 0, p = 0; i < pixelCount; i++, p += 3) {
    R[i] = data[p];
    G[i] = data[p + 1];
    B[i] = data[p + 2];
  }

  return {
    R,
    G,
    B,
    width,
    height,
    channels: 3,
    originalWidth,
    originalHeight,
    originalChannels: metadata.channels || 3,
    format: (metadata.format || 'png').toLowerCase(),
    originalBytes: buffer.length,
    originalSizeLabel: formatBytesLabel(buffer.length),
  };
}

/**
 * Produces normalized [0, 1] Float32Array channel views for linear-algebra ops.
 */
export function normalizePixelMatrices(tensor) {
  const count = tensor.width * tensor.height;
  const normR = new Float32Array(count);
  const normG = new Float32Array(count);
  const normB = new Float32Array(count);

  const inv255 = 1 / 255;
  for (let i = 0; i < count; i++) {
    normR[i] = tensor.R[i] * inv255;
    normG[i] = tensor.G[i] * inv255;
    normB[i] = tensor.B[i] * inv255;
  }

  return { normR, normG, normB, width: tensor.width, height: tensor.height };
}

/**
 * Converts planar Float32Array RGB channels into an interleaved Uint8ClampedArray.
 */
export function tensorToInterleavedRgb(tensor) {
  const count = tensor.width * tensor.height;
  const rgb = new Uint8ClampedArray(count * 3);
  const { R, G, B } = tensor;

  for (let i = 0, p = 0; i < count; i++, p += 3) {
    rgb[p] = clampByte(R[i]);
    rgb[p + 1] = clampByte(G[i]);
    rgb[p + 2] = clampByte(B[i]);
  }
  return rgb;
}

/**
 * Encodes planar R, G, B matrices into PNG, WebP, or JPEG via Sharp.
 */
export async function encodeTensorToOutput(tensor, options = {}) {
  const format = String(options.format || 'png').toLowerCase();
  const quality = Math.max(10, Math.min(100, Math.round(Number(options.quality ?? 86))));
  const interleaved = tensorToInterleavedRgb(tensor);

  const pipeline = sharp(Buffer.from(interleaved.buffer), {
    raw: {
      width: tensor.width,
      height: tensor.height,
      channels: 3,
    },
  });

  let outBuffer;
  let mimeType;
  let finalFormat;

  if (format === 'webp') {
    outBuffer = await pipeline.webp({ quality, effort: 4 }).toBuffer();
    mimeType = 'image/webp';
    finalFormat = 'webp';
  } else if (format === 'jpeg' || format === 'jpg') {
    outBuffer = await pipeline.jpeg({ quality, mozjpeg: true }).toBuffer();
    mimeType = 'image/jpeg';
    finalFormat = 'jpeg';
  } else {
    outBuffer = await pipeline.png({ compressionLevel: 8 }).toBuffer();
    mimeType = 'image/png';
    finalFormat = 'png';
  }

  return {
    dataUrl: `data:${mimeType};base64,${outBuffer.toString('base64')}`,
    bytes: outBuffer.length,
    sizeLabel: formatBytesLabel(outBuffer.length),
    format: finalFormat,
    mimeType,
  };
}
