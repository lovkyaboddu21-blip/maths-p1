/**
 * MatrixVision Linear Algebra Engine — 3. Spatial Convolution
 * -------------------------------------------------------------------------
 * Evaluates discrete 2D spatial filtering via an explicit nested-loop 3x3
 * Hadamard (element-wise) inner product between kernel K and the 3x3 local
 * image patch centered at pixel (i, j):
 *
 *     C[i][j] = sum_{u=-1}^{1} sum_{v=-1}^{1} K[u + 1][v + 1] * A[i + u][j + v]
 *
 * Supports named presets (`sobelX`, `sobelY`, `sobelMagnitude`, `laplacian`,
 * `sharpen`, `gaussian`) as well as custom 3x3 numeric kernels.
 */

import { computeLuminanceMatrix } from './tensorRepresentation.js';

export const KERNELS = {
  sobelX: [
    [-1, 0, 1],
    [-2, 0, 2],
    [-1, 0, 1],
  ],
  sobelY: [
    [-1, -2, -1],
    [0, 0, 0],
    [1, 2, 1],
  ],
  laplacian: [
    [0, 1, 0],
    [1, -4, 1],
    [0, 1, 0],
  ],
  sharpen: [
    [0, -1, 0],
    [-1, 5, -1],
    [0, -1, 0],
  ],
  gaussian: [
    [1 / 16, 2 / 16, 1 / 16],
    [2 / 16, 4 / 16, 2 / 16],
    [1 / 16, 2 / 16, 1 / 16],
  ],
};

export const CONVOLUTION_KERNELS = KERNELS;

function validateKernel3x3(kernel) {
  if (
    !Array.isArray(kernel) ||
    kernel.length !== 3 ||
    kernel.some((row) => !Array.isArray(row) || row.length !== 3)
  ) {
    const err = new Error('Custom convolution kernel must be a 3x3 numeric matrix.');
    err.statusCode = 400;
    throw err;
  }

  return kernel.map((row) =>
    row.map((val) => {
      const n = Number(val);
      if (!Number.isFinite(n)) {
        const err = new Error('All 3x3 kernel entries must be finite numbers.');
        err.statusCode = 400;
        throw err;
      }
      return n;
    })
  );
}

/**
 * Explicit nested-loop 3x3 Hadamard inner product with clamp-to-edge padding.
 */
export function hadamardConvolve3x3(A, width, height, kernel) {
  const out = new Float32Array(width * height);

  for (let i = 0; i < height; i++) {
    for (let j = 0; j < width; j++) {
      let sum = 0;
      for (let u = -1; u <= 1; u++) {
        const row = i + u < 0 ? 0 : i + u >= height ? height - 1 : i + u;
        const rowOffset = row * width;
        const kRow = kernel[u + 1];
        for (let v = -1; v <= 1; v++) {
          const col = j + v < 0 ? 0 : j + v >= width ? width - 1 : j + v;
          sum += kRow[v + 1] * A[rowOffset + col];
        }
      }
      out[i * width + j] = sum;
    }
  }

  return out;
}

/**
 * Applies a 3x3 kernel directly across R, G, B matrices and optionally boosts
 * crisp document contrast (linear scaling around mid-gray) for scan restoration.
 */
export function applyConvolution(
  { width, height, R, G, B },
  kernel = KERNELS.sharpen,
  options = {}
) {
  const validKernel = validateKernel3x3(kernel);
  const { contrastBoost = 1.0, label = 'custom' } = options;
  const total = width * height;

  const outR = hadamardConvolve3x3(R, width, height, validKernel);
  const outG = hadamardConvolve3x3(G, width, height, validKernel);
  const outB = hadamardConvolve3x3(B, width, height, validKernel);

  for (let idx = 0; idx < total; idx++) {
    let r = outR[idx];
    let g = outG[idx];
    let b = outB[idx];

    if (contrastBoost !== 1.0) {
      r = 128 + contrastBoost * (r - 128);
      g = 128 + contrastBoost * (g - 128);
      b = 128 + contrastBoost * (b - 128);
    }

    outR[idx] = r < 0 ? 0 : r > 255 ? 255 : r;
    outG[idx] = g < 0 ? 0 : g > 255 ? 255 : g;
    outB[idx] = b < 0 ? 0 : b > 255 ? 255 : b;
  }

  return {
    width,
    height,
    R: outR,
    G: outG,
    B: outB,
    telemetry: {
      preset: label,
      kernel: validKernel.map((row) => row.map((v) => Number(v.toFixed(4)))),
    },
  };
}

function renderContourMap(mag, total, style = 'blueprint') {
  const outR = new Float32Array(total);
  const outG = new Float32Array(total);
  const outB = new Float32Array(total);

  let maxMag = 1;
  for (let i = 0; i < total; i++) {
    const m = Math.abs(mag[i]);
    if (m > maxMag) maxMag = m;
  }

  const invNorm = 1.0 / Math.max(maxMag * 0.48, 1.0);
  for (let idx = 0; idx < total; idx++) {
    const val = Math.min(1.0, Math.pow(Math.abs(mag[idx]) * invNorm, 0.82));

    if (style === 'luminous') {
      // Glowing lavender-pearl contour lines on deep studio slate
      outR[idx] = 12 + val * 208;
      outG[idx] = 14 + val * 190;
      outB[idx] = 30 + val * 225;
    } else {
      // Architectural Blueprint: crisp dark obsidian drafting ink on warm cream paper (#FAF9F6)
      const ink = val > 0.08 ? Math.min(1.0, (val - 0.08) * 1.28) : 0.0;
      outR[idx] = 250 * (1 - ink) + 18 * ink;
      outG[idx] = 249 * (1 - ink) + 24 * ink;
      outB[idx] = 246 * (1 - ink) + 46 * ink;
    }
  }

  return { outR, outG, outB };
}

/**
 * Applies a named preset (`sobelX`, `sobelY`, `sobelMagnitude`/`sobel`,
 * `laplacian`, `sharpen`, `gaussian`) or custom 3x3 kernel matrix.
 */
export function applySpatialConvolution(
  matrices,
  { preset = 'sobelMagnitude', kernel = null, contrastBoost = 1.0 } = {}
) {
  const { width, height, R, G, B } = matrices;
  const total = width * height;

  if (kernel !== null && kernel !== undefined) {
    return applyConvolution(matrices, kernel, { contrastBoost, label: 'custom' });
  }

  const key = String(preset || 'sobelMagnitude');
  const lower = key.toLowerCase();

  if (lower === 'sobelx') {
    const Y = computeLuminanceMatrix(R, G, B, width, height);
    const gx = hadamardConvolve3x3(Y, width, height, KERNELS.sobelX);
    const { outR, outG, outB } = renderContourMap(gx, total, 'blueprint');
    return {
      width,
      height,
      R: outR,
      G: outG,
      B: outB,
      telemetry: { preset: 'sobelX', kernel: KERNELS.sobelX },
    };
  }

  if (lower === 'sobely') {
    const Y = computeLuminanceMatrix(R, G, B, width, height);
    const gy = hadamardConvolve3x3(Y, width, height, KERNELS.sobelY);
    const { outR, outG, outB } = renderContourMap(gy, total, 'blueprint');
    return {
      width,
      height,
      R: outR,
      G: outG,
      B: outB,
      telemetry: { preset: 'sobelY', kernel: KERNELS.sobelY },
    };
  }

  if (lower === 'sobelmagnitude' || lower === 'sobel') {
    const Y = computeLuminanceMatrix(R, G, B, width, height);
    const smoothY = hadamardConvolve3x3(Y, width, height, KERNELS.gaussian);
    const gx = hadamardConvolve3x3(smoothY, width, height, KERNELS.sobelX);
    const gy = hadamardConvolve3x3(smoothY, width, height, KERNELS.sobelY);

    const mag = new Float32Array(total);
    for (let idx = 0; idx < total; idx++) {
      mag[idx] = Math.sqrt(gx[idx] * gx[idx] + gy[idx] * gy[idx]);
    }

    const { outR, outG, outB } = renderContourMap(mag, total, 'blueprint');
    return {
      width,
      height,
      R: outR,
      G: outG,
      B: outB,
      telemetry: {
        preset: 'sobelMagnitude',
        kernel: { gx: KERNELS.sobelX, gy: KERNELS.sobelY },
      },
    };
  }

  if (lower === 'laplacian') {
    const Y = computeLuminanceMatrix(R, G, B, width, height);
    const smoothY = hadamardConvolve3x3(Y, width, height, KERNELS.gaussian);
    const lap = hadamardConvolve3x3(smoothY, width, height, KERNELS.laplacian);
    const { outR, outG, outB } = renderContourMap(lap, total, 'luminous');
    return {
      width,
      height,
      R: outR,
      G: outG,
      B: outB,
      telemetry: { preset: 'laplacian', kernel: KERNELS.laplacian },
    };
  }

  const chosenName = lower === 'gaussian' ? 'gaussian' : 'sharpen';
  return applyConvolution(matrices, KERNELS[chosenName], {
    contrastBoost,
    label: chosenName,
  });
}
