/**
 * MatrixVision Linear Algebra Engine — 7. Color Mood Transfer
 * -------------------------------------------------------------------------
 * Explicit 3D RGB statistical color alignment using mathjs:
 *
 * 1. Compute 3x1 mean RGB vectors (μ_src, μ_ref) and 3x3 covariance matrices
 *    (C_src, C_ref) of both source and reference images with 1e-4 * I
 *    Tikhonov regularization for numerical stability:
 *        C = (1 / N) * X^T * X + 1e-4 * I   (where X = P - 1 * μ^T)
 * 2. Compute eigendecomposition C = V * Λ * V^T via math.eigs(C) to construct
 *    symmetric matrix square roots:
 *        C_ref^(1/2)  = V_ref * diag(sqrt(λ_ref))      * V_ref^T
 *        C_src^(-1/2) = V_src * diag(1 / sqrt(λ_src))  * V_src^T
 * 3. Form linear color alignment operator via math.multiply:
 *        A = C_ref^(1/2) * C_src^(-1/2)
 *    and transform every source pixel vector x:
 *        x_new = (1 - α) * x + α * (A * (x - μ_src) + μ_ref)
 *    where α ∈ [0, 1] is the Mood Intensity slider.
 */

import { eigs, multiply } from 'mathjs';

/**
 * Curated editorial color atmospheres (mean vector + 3x3 covariance matrix).
 */
export const MOOD_PRESETS = {
  'warm-analog': {
    label: 'Warm Analog',
    mean: [148, 128, 108],
    covariance: [
      [2650, 2120, 1480],
      [2120, 2180, 1520],
      [1480, 1520, 1560],
    ],
  },
  'nordic-matte': {
    label: 'Nordic Matte',
    mean: [142, 148, 156],
    covariance: [
      [1480, 1340, 1290],
      [1340, 1520, 1460],
      [1290, 1460, 1740],
    ],
  },
  'golden-hour': {
    label: 'Golden Hour',
    mean: [164, 134, 96],
    covariance: [
      [3100, 2480, 1620],
      [2480, 2240, 1420],
      [1620, 1420, 1280],
    ],
  },
  'crisp-editorial': {
    label: 'Crisp Editorial',
    mean: [138, 136, 144],
    covariance: [
      [3250, 2820, 2760],
      [2820, 3140, 2940],
      [2760, 2940, 3380],
    ],
  },
};

/**
 * Computes 3x1 mean vector and 3x3 symmetric RGB covariance matrix
 * C = (1 / N) * X^T * X + 1e-4 * I.
 */
export function computeMeanAndCovariance({ width, height, R, G, B }) {
  const N = width * height;
  if (N === 0) {
    const err = new Error('Cannot compute color statistics of an empty image.');
    err.statusCode = 400;
    throw err;
  }

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (let i = 0; i < N; i++) {
    sumR += R[i];
    sumG += G[i];
    sumB += B[i];
  }

  const mR = sumR / N;
  const mG = sumG / N;
  const mB = sumB / N;

  let cxx = 0;
  let cxy = 0;
  let cxz = 0;
  let cyy = 0;
  let cyz = 0;
  let czz = 0;

  for (let i = 0; i < N; i++) {
    const dr = R[i] - mR;
    const dg = G[i] - mG;
    const db = B[i] - mB;
    cxx += dr * dr;
    cxy += dr * dg;
    cxz += dr * db;
    cyy += dg * dg;
    cyz += dg * db;
    czz += db * db;
  }

  // Regularization 1e-4 * I prevents singular inversion on flat color images
  const reg = 1e-4;
  return {
    mean: [mR, mG, mB],
    covariance: [
      [cxx / N + reg, cxy / N, cxz / N],
      [cxy / N, cyy / N + reg, cyz / N],
      [cxz / N, cyz / N, czz / N + reg],
    ],
  };
}

/**
 * Computes symmetric matrix power C^(p) = V * diag(λ^p) * V^T using math.eigs(C).
 */
function matrixSymmetricPower3x3(C, power) {
  const eig = eigs(C);

  const pairs = eig.eigenvectors.map((entry) => {
    const val = typeof entry.value === 'number' ? entry.value : Number(entry.value?.re ?? 1e-4);
    const rawVec = Array.isArray(entry.vector)
      ? entry.vector
      : entry.vector?.toArray
      ? entry.vector.toArray()
      : [1, 0, 0];

    const v0 = Number(rawVec[0]?.re ?? rawVec[0] ?? 0);
    const v1 = Number(rawVec[1]?.re ?? rawVec[1] ?? 0);
    const v2 = Number(rawVec[2]?.re ?? rawVec[2] ?? 0);
    const norm = Math.hypot(v0, v1, v2) || 1;

    return {
      lambda: Math.max(1e-4, val),
      vec: [v0 / norm, v1 / norm, v2 / norm],
    };
  });

  const out = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];

  for (let k = 0; k < 3; k++) {
    const scale = Math.pow(pairs[k].lambda, power);
    const v = pairs[k].vec;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        out[i][j] += scale * v[i] * v[j];
      }
    }
  }

  return out;
}

/**
 * Applies Color Mood Transfer:
 *   x_new = (1 - α) * x + α * (A * (x - μ_src) + μ_ref)
 * where A = C_ref^(1/2) * C_src^(-1/2).
 */
export function applyColorMoodTransfer(
  srcMatrices,
  { referenceMatrices = null, moodPreset = 'warm-analog', presetName = null, intensity = 0.85 } = {}
) {
  const { width, height, R, G, B } = srcMatrices;
  const srcStats = computeMeanAndCovariance(srcMatrices);

  const chosenKey = presetName || moodPreset || 'warm-analog';
  let refStats;
  let moodLabel = chosenKey;

  if (referenceMatrices) {
    refStats = computeMeanAndCovariance(referenceMatrices);
    moodLabel = 'custom-reference';
  } else {
    const preset = MOOD_PRESETS[chosenKey] || MOOD_PRESETS['warm-analog'];
    refStats = {
      mean: preset.mean,
      covariance: preset.covariance,
    };
    moodLabel = preset.label;
  }

  const cRefSqrt = matrixSymmetricPower3x3(refStats.covariance, 0.5);
  const cSrcInvSqrt = matrixSymmetricPower3x3(srcStats.covariance, -0.5);
  const A = multiply(cRefSqrt, cSrcInvSqrt);

  const rawAlpha = Number(intensity);
  const normalizedAlpha = rawAlpha > 1 ? rawAlpha / 100 : rawAlpha;
  const alpha = Math.max(0, Math.min(1, Number.isFinite(normalizedAlpha) ? normalizedAlpha : 0.85));
  const invAlpha = 1.0 - alpha;

  const [msR, msG, msB] = srcStats.mean;
  const [mrR, mrG, mrB] = refStats.mean;

  const total = width * height;
  const outR = new Float32Array(total);
  const outG = new Float32Array(total);
  const outB = new Float32Array(total);

  const [[a00, a01, a02], [a10, a11, a12], [a20, a21, a22]] = A;

  for (let i = 0; i < total; i++) {
    const r = R[i];
    const g = G[i];
    const b = B[i];

    const dr = r - msR;
    const dg = g - msG;
    const db = b - msB;

    const alignedR = a00 * dr + a01 * dg + a02 * db + mrR;
    const alignedG = a10 * dr + a11 * dg + a12 * db + mrG;
    const alignedB = a20 * dr + a21 * dg + a22 * db + mrB;

    const blendedR = invAlpha * r + alpha * alignedR;
    const blendedG = invAlpha * g + alpha * alignedG;
    const blendedB = invAlpha * b + alpha * alignedB;

    outR[i] = blendedR < 0 ? 0 : blendedR > 255 ? 255 : blendedR;
    outG[i] = blendedG < 0 ? 0 : blendedG > 255 ? 255 : blendedG;
    outB[i] = blendedB < 0 ? 0 : blendedB > 255 ? 255 : blendedB;
  }

  return {
    width,
    height,
    R: outR,
    G: outG,
    B: outB,
    telemetry: {
      mood: moodLabel,
      intensity: Number(alpha.toFixed(2)),
      sourceMean: srcStats.mean.map((v) => Number(v.toFixed(2))),
      referenceMean: refStats.mean.map((v) => Number(v.toFixed(2))),
      colorTransformMatrix: A.map((row) => row.map((v) => Number(v.toFixed(4)))),
    },
  };
}
