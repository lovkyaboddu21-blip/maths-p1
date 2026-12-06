/**
 * MatrixVision Linear Algebra Engine — 6. Eigenvector Color Space (RGB PCA)
 * -------------------------------------------------------------------------
 * Treats every pixel in an H x W image as a vector p_i = [R_i, G_i, B_i]^T ∈ ℝ^3,
 * stacking all N = H * W vectors into the data matrix P ∈ ℝ^{N × 3}.
 *
 * 1. Mean color vector:
 *        μ = (1 / N) * sum_{i=1}^{N} p_i
 * 2. Mean-centered pixel matrix:
 *        X = P - 1 * μ^T
 * 3. Symmetric 3x3 Covariance Matrix:
 *        C = (1 / N) * X^T * X
 * 4. Spectral Eigendecomposition:
 *        C * v_j = λ_j * v_j   (j = 1, 2, 3)
 *    solved via math.eigs(C), yielding descending eigenvalues λ_1 >= λ_2 >= λ_3
 *    and orthonormal principal eigenvectors.
 * 5. Samples 5 designer palette hex codes along the primary eigenvector axis:
 *        p(t) = clamp(μ + t * sqrt(λ_1) * v_1, 0, 255)
 *    and 1,500 representative [R, G, B] points for 3D visualization.
 */

import { eigs } from 'mathjs';

function rgbToHex(r, g, b) {
  const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const hex = (n) => clampByte(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/**
 * Computes 3x3 RGB covariance matrix C = (1/N) X^T X, eigenvalues, orthonormal
 * eigenvectors via math.eigs(C), 5 dominant palette hex swatches along v_1,
 * and 1,500 sampled [R, G, B] points.
 */
export function analyzeColorSpacePCA({ width, height, R, G, B }, maxPoints = 1500) {
  const N = width * height;
  if (N === 0) {
    const err = new Error('Cannot analyze color space of an empty image.');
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
  const meanR = sumR / N;
  const meanG = sumG / N;
  const meanB = sumB / N;

  let cxx = 0;
  let cxy = 0;
  let cxz = 0;
  let cyy = 0;
  let cyz = 0;
  let czz = 0;

  for (let i = 0; i < N; i++) {
    const dx = R[i] - meanR;
    const dy = G[i] - meanG;
    const dz = B[i] - meanB;
    cxx += dx * dx;
    cxy += dx * dy;
    cxz += dx * dz;
    cyy += dy * dy;
    cyz += dy * dz;
    czz += dz * dz;
  }

  const eps = 1e-6;
  const covarianceMatrix = [
    [cxx / N + eps, cxy / N, cxz / N],
    [cxy / N, cyy / N + eps, cyz / N],
    [cxz / N, cyz / N, czz / N + eps],
  ];

  const eigResult = eigs(covarianceMatrix);

  const pairs = eigResult.eigenvectors.map((entry) => {
    const val = typeof entry.value === 'number' ? entry.value : Number(entry.value?.re ?? 0);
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
      eigenvalue: Math.max(0, val),
      eigenvector: [
        Number((v0 / norm).toFixed(5)),
        Number((v1 / norm).toFixed(5)),
        Number((v2 / norm).toFixed(5)),
      ],
    };
  });

  pairs.sort((a, b) => b.eigenvalue - a.eigenvalue);

  // Sample 5 distinct designer palette hex codes along the primary eigenvector axis
  const primaryVec = pairs[0]?.eigenvector || [0.577, 0.577, 0.577];
  const std1 = Math.sqrt(Math.max(pairs[0]?.eigenvalue || 400, 100));
  const offsets = [-1.35, -0.68, 0, 0.68, 1.35];
  const dominantPaletteHex = offsets.map((t) =>
    rgbToHex(
      meanR + t * std1 * primaryVec[0],
      meanG + t * std1 * primaryVec[1],
      meanB + t * std1 * primaryVec[2]
    )
  );

  const sampleCount = Math.min(maxPoints, N);
  const step = N / sampleCount;
  const pointCloud = [];
  const spatialSamples = [];

  for (let s = 0; s < sampleCount; s++) {
    const idx = Math.min(N - 1, Math.floor(s * step));
    const y = Math.floor(idx / width);
    const x = idx - y * width;
    const r = Math.round(R[idx]);
    const g = Math.round(G[idx]);
    const b = Math.round(B[idx]);
    const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

    pointCloud.push([r, g, b]);
    spatialSamples.push([
      Number((x / Math.max(width - 1, 1) - 0.5).toFixed(4)),
      Number((0.5 - y / Math.max(height - 1, 1)).toFixed(4)),
      Number(luma.toFixed(4)),
    ]);
  }

  return {
    meanVector: [
      Number(meanR.toFixed(2)),
      Number(meanG.toFixed(2)),
      Number(meanB.toFixed(2)),
    ],
    covarianceMatrix: covarianceMatrix.map((row) =>
      row.map((val) => Number(val.toFixed(2)))
    ),
    eigenvalues: pairs.map((p) => Number(p.eigenvalue.toFixed(2))),
    eigenvectors: pairs.map((p) => p.eigenvector),
    dominantPaletteHex,
    pointCloud,
    spatialSamples,
    aspect: Number((width / Math.max(height, 1)).toFixed(4)),
  };
}

/**
 * Projects RGB vectors onto the top principal subspace V_k (trimming redundant
 * chromatic variance along trailing eigenvector v_3) for lightweight web assets.
 */
export function optimizePaletteProjection({ width, height, R, G, B }, pca) {
  const N = width * height;
  const [mR, mG, mB] = pca.meanVector;
  const v1 = pca.eigenvectors[0];
  const v2 = pca.eigenvectors[1];

  const outR = new Float32Array(N);
  const outG = new Float32Array(N);
  const outB = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    const dx = R[i] - mR;
    const dy = G[i] - mG;
    const dz = B[i] - mB;

    const c1 = dx * v1[0] + dy * v1[1] + dz * v1[2];
    const c2 = dx * v2[0] + dy * v2[1] + dz * v2[2];

    const r = mR + c1 * v1[0] + c2 * v2[0];
    const g = mG + c1 * v1[1] + c2 * v2[1];
    const b = mB + c1 * v1[2] + c2 * v2[2];

    outR[i] = r < 0 ? 0 : r > 255 ? 255 : r;
    outG[i] = g < 0 ? 0 : g > 255 ? 255 : g;
    outB[i] = b < 0 ? 0 : b > 255 ? 255 : b;
  }

  return { width, height, R: outR, G: outG, B: outB };
}

export const analyzeEigenColorSpace = analyzeColorSpacePCA;
