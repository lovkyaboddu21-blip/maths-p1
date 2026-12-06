/**
 * MatrixVision Linear Algebra Engine — 1. Tensor Representation
 * -------------------------------------------------------------------------
 * Models an H x W RGB photograph as a rank-3 tensor:
 *
 *     T ∈ ℝ^{H × W × 3}
 *
 * Slicing along the color channel axis c ∈ {0, 1, 2} produces three decoupled
 * 2D matrices R, G, B ∈ ℝ^{H × W}.
 *
 * Perceptual grayscale luminance Y ∈ ℝ^{H × W} is computed via the pixelwise
 * Euclidean dot product with ITU-R BT.601 luminance weights w = [0.299, 0.587, 0.114]^T:
 *
 *     Y[i, j] = w^T p[i, j] = 0.299 R[i, j] + 0.587 G[i, j] + 0.114 B[i, j]
 *
 * Also supports clamped 5x5 integer submatrix (patch) extraction centered at
 * coordinate (x, y) for numerical matrix inspection.
 */

export const LUMA_WEIGHTS = [0.299, 0.587, 0.114];

/**
 * Slices an interleaved RGBA pixel buffer into H x W Float32Array R, G, B matrices.
 */
export function sliceTensorChannels(rgbaData, width, height) {
  const totalPixels = width * height;
  const R = new Float32Array(totalPixels);
  const G = new Float32Array(totalPixels);
  const B = new Float32Array(totalPixels);

  for (let idx = 0; idx < totalPixels; idx++) {
    const offset = idx * 4;
    R[idx] = rgbaData[offset];
    G[idx] = rgbaData[offset + 1];
    B[idx] = rgbaData[offset + 2];
  }

  return { width, height, R, G, B };
}

/**
 * Computes luminance matrix Y = 0.299*R + 0.587*G + 0.114*B via dot product.
 */
export function computeLuminanceMatrix(R, G, B, width, height) {
  const totalPixels = width * height;
  const Y = new Float32Array(totalPixels);
  const [wR, wG, wB] = LUMA_WEIGHTS;

  for (let idx = 0; idx < totalPixels; idx++) {
    Y[idx] = wR * R[idx] + wG * G[idx] + wB * B[idx];
  }

  return Y;
}

/**
 * Extracts clamped 5x5 integer submatrices for R, G, B, and Luminance
 * centered around pixel coordinate (x, y).
 */
export function extractPatch5x5({ width, height, R, G, B }, rawX = 0, rawY = 0) {
  const xNum = Number(rawX);
  const yNum = Number(rawY);
  if (!Number.isFinite(xNum) || !Number.isFinite(yNum)) {
    const err = new Error('Coordinates (x, y) must be finite numbers.');
    err.statusCode = 400;
    throw err;
  }

  const cx = Math.max(0, Math.min(width - 1, Math.round(xNum)));
  const cy = Math.max(0, Math.min(height - 1, Math.round(yNum)));
  const [wR, wG, wB] = LUMA_WEIGHTS;

  const patchR = [];
  const patchG = [];
  const patchB = [];
  const patchLuma = [];

  for (let dy = -2; dy <= 2; dy++) {
    const py = Math.max(0, Math.min(height - 1, cy + dy));
    const rowR = [];
    const rowG = [];
    const rowB = [];
    const rowL = [];

    for (let dx = -2; dx <= 2; dx++) {
      const px = Math.max(0, Math.min(width - 1, cx + dx));
      const idx = py * width + px;
      const r = Math.round(R[idx]);
      const g = Math.round(G[idx]);
      const b = Math.round(B[idx]);
      const lum = Math.round(wR * r + wG * g + wB * b);

      rowR.push(r);
      rowG.push(g);
      rowB.push(b);
      rowL.push(lum);
    }

    patchR.push(rowR);
    patchG.push(rowG);
    patchB.push(rowB);
    patchLuma.push(rowL);
  }

  return {
    dimensions: { width, height, channels: 3 },
    center: { x: cx, y: cy },
    patches: {
      R: patchR,
      G: patchG,
      B: patchB,
      luminance: patchLuma,
    },
  };
}

/**
 * Computes tensor shape and Frobenius energy statistics.
 */
export function computeTensorStats(R, G, B, width, height) {
  const n = width * height;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let energySq = 0;

  for (let idx = 0; idx < n; idx++) {
    const r = R[idx];
    const g = G[idx];
    const b = B[idx];
    sumR += r;
    sumG += g;
    sumB += b;
    energySq += r * r + g * g + b * b;
  }

  return {
    tensorShape: [height, width, 3],
    pixelCount: n,
    meanRGB: [
      Number((sumR / Math.max(n, 1)).toFixed(2)),
      Number((sumG / Math.max(n, 1)).toFixed(2)),
      Number((sumB / Math.max(n, 1)).toFixed(2)),
    ],
    frobeniusNorm: Number(Math.sqrt(energySq).toFixed(2)),
  };
}
