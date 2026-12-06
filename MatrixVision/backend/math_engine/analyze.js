/**
 * MatrixVision Stage 5: ANALYZE (analyze.js)
 * Pure JS Float32Array / Uint32Array implementations of:
 *  - Channel histograms & brightness/contrast summary metrics
 *  - 3x3 Sobel structural edge density scoring
 *  - Exact 3x3 RGB Covariance matrix PCA (Jacobi eigensolver) & dominant palette swatch extraction
 */

import { convolveChannel3x3, computeLuminancePlane } from './enhance.js';

function rgbToHex(r, g, b) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0').toUpperCase())
      .join('')
  );
}

/**
 * Exact 3x3 symmetric Jacobi eigendecomposition returning sorted eigenvalues & eigenvectors.
 */
function eigenSymmetric3x3(cov) {
  const A = [
    [cov[0][0], cov[0][1], cov[0][2]],
    [cov[1][0], cov[1][1], cov[1][2]],
    [cov[2][0], cov[2][1], cov[2][2]],
  ];
  const V = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  for (let sweep = 0; sweep < 25; sweep++) {
    let p = 0;
    let q = 1;
    let maxOff = Math.abs(A[0][1]);
    if (Math.abs(A[0][2]) > maxOff) {
      maxOff = Math.abs(A[0][2]);
      p = 0;
      q = 2;
    }
    if (Math.abs(A[1][2]) > maxOff) {
      maxOff = Math.abs(A[1][2]);
      p = 1;
      q = 2;
    }

    if (maxOff < 1e-10) break;

    const app = A[p][p];
    const aqq = A[q][q];
    const apq = A[p][q];

    const phi = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(phi);
    const s = Math.sin(phi);

    for (let k = 0; k < 3; k++) {
      if (k === p || k === q) continue;
      const akp = A[k][p];
      const akq = A[k][q];
      A[k][p] = A[p][k] = c * akp - s * akq;
      A[k][q] = A[q][k] = s * akp + c * akq;
    }

    A[p][p] = c * c * app - 2 * c * s * apq + s * s * aqq;
    A[q][q] = s * s * app + 2 * c * s * apq + c * c * aqq;
    A[p][q] = A[q][p] = 0;

    for (let k = 0; k < 3; k++) {
      const vkp = V[k][p];
      const vkq = V[k][q];
      V[k][p] = c * vkp - s * vkq;
      V[k][q] = s * vkp + c * vkq;
    }
  }

  const pairs = [0, 1, 2]
    .map((idx) => ({
      value: Math.max(0, A[idx][idx]),
      vector: [V[0][idx], V[1][idx], V[2][idx]],
    }))
    .sort((a, b) => b.value - a.value);

  return pairs;
}

/**
 * Computes compact 32-bin normalized histograms & full brightness/contrast metrics.
 */
function computeHistogramsAndContrast(tensor, Y) {
  const count = tensor.width * tensor.height;
  const binsR = new Uint32Array(32);
  const binsG = new Uint32Array(32);
  const binsB = new Uint32Array(32);
  const binsY = new Uint32Array(32);
  const histY256 = new Uint32Array(256);

  const { R, G, B } = tensor;
  let sumY = 0;
  let sumY2 = 0;

  for (let i = 0; i < count; i++) {
    const r = Math.min(255, Math.max(0, Math.round(R[i])));
    const g = Math.min(255, Math.max(0, Math.round(G[i])));
    const b = Math.min(255, Math.max(0, Math.round(B[i])));
    const y = Math.min(255, Math.max(0, Math.round(Y[i])));

    binsR[r >> 3]++;
    binsG[g >> 3]++;
    binsB[b >> 3]++;
    binsY[y >> 3]++;
    histY256[y]++;

    sumY += Y[i];
    sumY2 += Y[i] * Y[i];
  }

  const meanY = sumY / count;
  const varianceY = Math.max(0, sumY2 / count - meanY * meanY);
  const stdY = Math.sqrt(varianceY);

  // Percentiles
  let acc = 0;
  let p02 = 0;
  let p50 = 128;
  let p98 = 255;
  let gotP02 = false;
  let gotP50 = false;

  for (let i = 0; i < 256; i++) {
    acc += histY256[i];
    if (!gotP02 && acc >= count * 0.02) {
      p02 = i;
      gotP02 = true;
    }
    if (!gotP50 && acc >= count * 0.5) {
      p50 = i;
      gotP50 = true;
    }
    if (acc >= count * 0.98) {
      p98 = i;
      break;
    }
  }

  const normalize32 = (arr) => {
    let peak = 1;
    for (let i = 0; i < 32; i++) if (arr[i] > peak) peak = arr[i];
    const out = new Array(32);
    for (let i = 0; i < 32; i++) out[i] = Number((arr[i] / peak).toFixed(3));
    return out;
  };

  // Weighted score combining RMS spread + dynamic range
  const rawContrastScore = Math.round(
    Math.min(100, (stdY / 72) * 58 + ((p98 - p02) / 255) * 42)
  );
  const contrastLabel =
    rawContrastScore >= 68 ? 'High Contrast' : rawContrastScore >= 40 ? 'Balanced' : 'Soft Tone';

  return {
    histograms: {
      r: normalize32(binsR),
      g: normalize32(binsG),
      b: normalize32(binsB),
      luma: normalize32(binsY),
    },
    brightnessPct: Number(((meanY / 255) * 100).toFixed(1)),
    contrastScore: rawContrastScore,
    contrastLabel,
    dynamicRange: p98 - p02,
    medianLuma: p50,
  };
}

/**
 * Computes structural edge density score using 3x3 Sobel gradients on luminance.
 */
function computeEdgeDensity(Y, width, height) {
  const gx = convolveChannel3x3(Y, width, height, [-1, 0, 1, -2, 0, 2, -1, 0, 1]);
  const gy = convolveChannel3x3(Y, width, height, [-1, -2, -1, 0, 0, 0, 1, 2, 1]);

  const count = width * height;
  let strongEdges = 0;
  let gradSum = 0;
  const edgeThreshold = 42;

  for (let i = 0; i < count; i++) {
    const mag = Math.hypot(gx[i], gy[i]);
    gradSum += mag;
    if (mag >= edgeThreshold) strongEdges++;
  }

  const edgeDensityPct = Number(((strongEdges / count) * 100).toFixed(1));
  const meanGradient = Number((gradSum / count).toFixed(1));
  const detailLabel =
    edgeDensityPct >= 20 ? 'High Detail' : edgeDensityPct >= 9 ? 'Balanced Detail' : 'Clean Surface';

  return {
    edgeDensityPct,
    meanGradient,
    detailLabel,
  };
}

/**
 * Extracts 3x3 RGB covariance PCA eigenvectors + 5 deterministic color swatches.
 */
function computeColorCovariancePCA(tensor, maxSamples = 1200) {
  const { width, height, R, G, B } = tensor;
  const totalPixels = width * height;
  const step = Math.max(1, Math.floor(totalPixels / maxSamples));

  const samples = [];
  const spatialSamples = [];
  const wInv = 1 / Math.max(1, width - 1);
  const hInv = 1 / Math.max(1, height - 1);

  for (let i = 0; i < totalPixels; i += step) {
    const r = R[i];
    const g = G[i];
    const b = B[i];
    samples.push([r, g, b]);

    const px = i % width;
    const py = (i - px) / width;
    const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    spatialSamples.push([
      Number((px * wInv - 0.5).toFixed(4)),
      Number((-(py * hInv - 0.5)).toFixed(4)),
      Number(luma.toFixed(4)),
    ]);

    if (samples.length >= maxSamples) break;
  }

  const n = Math.max(1, samples.length);
  const mean = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    mean[0] += samples[i][0];
    mean[1] += samples[i][1];
    mean[2] += samples[i][2];
  }
  mean[0] /= n;
  mean[1] /= n;
  mean[2] /= n;

  const cov = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];

  for (let i = 0; i < n; i++) {
    const dr = samples[i][0] - mean[0];
    const dg = samples[i][1] - mean[1];
    const db = samples[i][2] - mean[2];
    cov[0][0] += dr * dr;
    cov[0][1] += dr * dg;
    cov[0][2] += dr * db;
    cov[1][1] += dg * dg;
    cov[1][2] += dg * db;
    cov[2][2] += db * db;
  }

  const denom = Math.max(1, n - 1);
  cov[0][0] /= denom;
  cov[0][1] = cov[1][0] = cov[0][1] / denom;
  cov[0][2] = cov[2][0] = cov[0][2] / denom;
  cov[1][1] /= denom;
  cov[1][2] = cov[2][1] = cov[1][2] / denom;
  cov[2][2] /= denom;

  const eigenPairs = eigenSymmetric3x3(cov);
  const totalEig = eigenPairs.reduce((sum, item) => sum + item.value, 0) || 1;
  const varianceExplainedPct = eigenPairs.map((item) =>
    Number(((item.value / totalEig) * 100).toFixed(1))
  );

  // Project samples onto principal axis PC1 to seed deterministic k-means color swatches
  const pc1 = eigenPairs[0].vector;
  const projections = samples.map((rgb, idx) => ({
    idx,
    proj:
      (rgb[0] - mean[0]) * pc1[0] +
      (rgb[1] - mean[1]) * pc1[1] +
      (rgb[2] - mean[2]) * pc1[2],
  }));
  projections.sort((a, b) => a.proj - b.proj);

  const K = 5;
  const centroids = Array.from({ length: K }, (_, k) => {
    const sampleIdx = projections[Math.floor(((k + 0.5) / K) * (projections.length - 1))].idx;
    return [...samples[sampleIdx]];
  });

  const assignments = new Uint8Array(n);
  for (let iter = 0; iter < 6; iter++) {
    const sums = Array.from({ length: K }, () => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const [sr, sg, sb] = samples[i];
      let bestK = 0;
      let bestD = Infinity;
      for (let k = 0; k < K; k++) {
        const dr = sr - centroids[k][0];
        const dg = sg - centroids[k][1];
        const db = sb - centroids[k][2];
        const d = dr * dr + dg * dg + db * db;
        if (d < bestD) {
          bestD = d;
          bestK = k;
        }
      }
      assignments[i] = bestK;
      sums[bestK][0] += sr;
      sums[bestK][1] += sg;
      sums[bestK][2] += sb;
      sums[bestK][3] += 1;
    }

    for (let k = 0; k < K; k++) {
      if (sums[k][3] > 0) {
        centroids[k][0] = sums[k][0] / sums[k][3];
        centroids[k][1] = sums[k][1] / sums[k][3];
        centroids[k][2] = sums[k][2] / sums[k][3];
      }
    }
  }

  const clusterCounts = new Uint32Array(K);
  for (let i = 0; i < n; i++) clusterCounts[assignments[i]]++;

  const dominantPalette = centroids
    .map((c, k) => ({
      hex: rgbToHex(c[0], c[1], c[2]),
      rgb: [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])],
      sharePct: Number(((clusterCounts[k] / n) * 100).toFixed(1)),
    }))
    .filter((item) => item.sharePct > 0)
    .sort((a, b) => b.sharePct - a.sharePct);

  const pointCloud = samples.map(([r, g, b]) => ({
    rgb: [Math.round(r), Math.round(g), Math.round(b)],
    hex: rgbToHex(r, g, b),
  }));

  const meanVector = mean.map((v) => Number(v.toFixed(1)));
  const eigenvectors = eigenPairs.map((p) => p.vector.map((x) => Number(x.toFixed(4))));

  return {
    pca: {
      meanRgb: meanVector,
      eigenvalues: eigenPairs.map((p) => Number(p.value.toFixed(1))),
      eigenvectors,
      varianceExplainedPct,
    },
    meanVector,
    eigenvectors,
    dominantPalette,
    dominantPaletteHex: dominantPalette.map((p) => p.hex),
    pointCloud,
    spatialSamples,
    aspect: Number((width / Math.max(1, height)).toFixed(3)),
  };
}

/**
 * Runs complete Stage 5 Analysis on a planar RGB tensor.
 */
export function analyzeImageTensor(tensor) {
  const Y = computeLuminancePlane(tensor);
  const { histograms, brightnessPct, contrastScore, contrastLabel, dynamicRange } =
    computeHistogramsAndContrast(tensor, Y);
  const edgeStats = computeEdgeDensity(Y, tensor.width, tensor.height);
  const colorAnalysis = computeColorCovariancePCA(tensor, 1200);

  return {
    dimensions: {
      width: tensor.width,
      height: tensor.height,
      originalWidth: tensor.originalWidth || tensor.width,
      originalHeight: tensor.originalHeight || tensor.height,
      channels: tensor.originalChannels || tensor.channels || 3,
      format: tensor.format || 'png',
    },
    fileSize: {
      originalBytes: tensor.originalBytes || 0,
      originalSizeLabel: tensor.originalSizeLabel || '',
    },
    brightnessPct,
    contrastScore,
    contrastLabel,
    dynamicRange,
    edgeDensityPct: edgeStats.edgeDensityPct,
    meanGradient: edgeStats.meanGradient,
    detailLabel: edgeStats.detailLabel,
    histograms,
    dominantPalette: colorAnalysis.dominantPalette,
    dominantPaletteHex: colorAnalysis.dominantPaletteHex,
    pca: colorAnalysis.pca,
    meanVector: colorAnalysis.meanVector,
    eigenvectors: colorAnalysis.eigenvectors,
    aspect: colorAnalysis.aspect,
    spatialSamples: colorAnalysis.spatialSamples,
    pointCloud: colorAnalysis.pointCloud,
  };
}
