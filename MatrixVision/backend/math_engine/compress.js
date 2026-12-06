/**
 * MatrixVision Stage 4: COMPRESS (compress.js)
 * Pure JS Float32Array implementations of:
 *  - Rank-k Singular Value Decomposition (SVD) channel approximation via deflated power iteration
 *  - 8x8 2D Orthonormal Discrete Cosine Transform (DCT) frequency energy filtering
 *  - Real Sharp WebP/JPEG encoding returning exact byte reduction metrics
 */

import { encodeTensorToOutput } from './reader.js';

const DCT_8 = (() => {
  const C = new Float32Array(64);
  for (let u = 0; u < 8; u++) {
    const alpha = u === 0 ? Math.sqrt(1 / 8) : Math.sqrt(2 / 8);
    for (let x = 0; x < 8; x++) {
      C[u * 8 + x] = alpha * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
    }
  }
  return C;
})();

/**
 * Low-rank k SVD reconstruction for a Height x Width Float32Array matrix.
 * Uses residual deflation + Gram-Schmidt re-orthogonalization on right singular vectors.
 */
function approximateChannelRankSVD(channel, width, height, targetRank) {
  const count = width * height;
  const maxRank = Math.min(width, height, 48);
  const rank = Math.max(1, Math.min(maxRank, Math.round(targetRank)));

  const residual = new Float32Array(channel);
  const recon = new Float32Array(count);

  let totalEnergy = 0;
  for (let i = 0; i < count; i++) {
    const val = channel[i];
    totalEnergy += val * val;
  }

  const prevV = [];
  const u = new Float32Array(height);
  const v = new Float32Array(width);
  let capturedEnergy = 0;

  for (let k = 0; k < rank; k++) {
    // Deterministic seeded initial vector across columns
    let vNorm = 0;
    for (let j = 0; j < width; j++) {
      const val = Math.cos((j + 1) * (k + 1) * 0.37) + 1.15;
      v[j] = val;
      vNorm += val * val;
    }
    vNorm = Math.sqrt(vNorm) || 1;
    for (let j = 0; j < width; j++) v[j] /= vNorm;

    // 4 alternating power-iteration sweeps converge top triplet on natural image spectra
    for (let iter = 0; iter < 4; iter++) {
      // u = R * v
      let uSq = 0;
      for (let y = 0; y < height; y++) {
        const row = y * width;
        let acc = 0;
        for (let x = 0; x < width; x++) {
          acc += residual[row + x] * v[x];
        }
        u[y] = acc;
        uSq += acc * acc;
      }

      const uLen = Math.sqrt(uSq);
      if (uLen < 1e-6) break;
      const invU = 1 / uLen;
      for (let y = 0; y < height; y++) u[y] *= invU;

      // v = R^T * u
      v.fill(0);
      for (let y = 0; y < height; y++) {
        const uy = u[y];
        const row = y * width;
        for (let x = 0; x < width; x++) {
          v[x] += residual[row + x] * uy;
        }
      }

      // Modified Gram-Schmidt against previously extracted right singular vectors
      for (let p = 0; p < prevV.length; p++) {
        const vp = prevV[p];
        let dot = 0;
        for (let x = 0; x < width; x++) dot += v[x] * vp[x];
        for (let x = 0; x < width; x++) v[x] -= dot * vp[x];
      }

      let vSq = 0;
      for (let x = 0; x < width; x++) vSq += v[x] * v[x];
      const vLen = Math.sqrt(vSq);
      if (vLen < 1e-6) break;
      const invV = 1 / vLen;
      for (let x = 0; x < width; x++) v[x] *= invV;
    }

    // Compute exact Rayleigh quotient sigma = u^T * R * v
    let sigma = 0;
    u.fill(0);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let acc = 0;
      for (let x = 0; x < width; x++) {
        acc += residual[row + x] * v[x];
      }
      u[y] = acc;
      sigma += acc * acc;
    }
    sigma = Math.sqrt(sigma);
    if (sigma < 1e-4) break;

    const invS = 1 / sigma;
    for (let y = 0; y < height; y++) u[y] *= invS;

    prevV.push(new Float32Array(v));
    capturedEnergy += sigma * sigma;

    // Deflate residual & accumulate low-rank reconstruction
    for (let y = 0; y < height; y++) {
      const sU = sigma * u[y];
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const delta = sU * v[x];
        residual[row + x] -= delta;
        recon[row + x] += delta;
      }
    }
  }

  for (let i = 0; i < count; i++) {
    if (recon[i] < 0) recon[i] = 0;
    else if (recon[i] > 255) recon[i] = 255;
  }

  return {
    data: recon,
    capturedEnergy,
    totalEnergy,
    rankUsed: prevV.length,
  };
}

/**
 * Applies 8x8 2D Block DCT low-pass energy filtering to prune high-frequency grain.
 */
function applyBlockDctFiltering(channel, width, height, dctRetention = 0.85) {
  if (dctRetention >= 0.99) return channel;

  const out = new Float32Array(channel);
  const block = new Float32Array(64);
  const temp = new Float32Array(64);
  const coeff = new Float32Array(64);

  // Max Manhattan spectral index (0..14) preserved per 8x8 frequency block
  const maxFreqIndex = Math.max(2, Math.min(14, Math.round(2 + dctRetention * 12)));

  for (let by = 0; by + 8 <= height; by += 8) {
    for (let bx = 0; bx + 8 <= width; bx += 8) {
      for (let y = 0; y < 8; y++) {
        const srcRow = (by + y) * width + bx;
        for (let x = 0; x < 8; x++) {
          block[y * 8 + x] = channel[srcRow + x] - 128;
        }
      }

      // Forward: coeff = C * block * C^T
      for (let u = 0; u < 8; u++) {
        const cRow = u * 8;
        for (let x = 0; x < 8; x++) {
          let sum = 0;
          for (let y = 0; y < 8; y++) {
            sum += DCT_8[cRow + y] * block[y * 8 + x];
          }
          temp[u * 8 + x] = sum;
        }
      }

      for (let u = 0; u < 8; u++) {
        for (let v = 0; v < 8; v++) {
          if (u + v > maxFreqIndex) {
            coeff[u * 8 + v] = 0;
            continue;
          }
          let sum = 0;
          const vRow = v * 8;
          for (let x = 0; x < 8; x++) {
            sum += temp[u * 8 + x] * DCT_8[vRow + x];
          }
          coeff[u * 8 + v] = sum;
        }
      }

      // Inverse: outBlock = C^T * coeff * C
      for (let y = 0; y < 8; y++) {
        for (let v = 0; v < 8; v++) {
          let sum = 0;
          for (let u = 0; u < 8; u++) {
            sum += DCT_8[u * 8 + y] * coeff[u * 8 + v];
          }
          temp[y * 8 + v] = sum;
        }
      }

      for (let y = 0; y < 8; y++) {
        const dstRow = (by + y) * width + bx;
        for (let x = 0; x < 8; x++) {
          let val = 0;
          for (let v = 0; v < 8; v++) {
            val += temp[y * 8 + v] * DCT_8[v * 8 + x];
          }
          const pixel = val + 128;
          out[dstRow + x] = pixel < 0 ? 0 : pixel > 255 ? 255 : pixel;
        }
      }
    }
  }

  return out;
}

/**
 * Executes Stage 4 Compression:
 *  1) Optional rank-k SVD channel approximation (or rapid DCT frequency pruning)
 *  2) Real Sharp WebP/JPEG encoding with exact original vs. output byte accounting
 */
export async function applyCompressStage(tensor, options = {}) {
  const rank = Math.max(2, Math.min(48, Math.round(Number(options.rank ?? 24))));
  const dctRetention = Math.max(0.2, Math.min(1.0, Number(options.dctRetention ?? 0.78)));
  const format = String(options.format || 'webp').toLowerCase();
  const quality = Math.max(15, Math.min(96, Math.round(Number(options.quality ?? 74))));
  const skipSvd = options.skipSvd === true || options.skipSvd === 'true';

  let compR = tensor.R;
  let compG = tensor.G;
  let compB = tensor.B;
  let rankUsed = Math.min(tensor.width, tensor.height);
  let spectralEnergyPct = 99.5;

  if (!skipSvd) {
    const resR = approximateChannelRankSVD(tensor.R, tensor.width, tensor.height, rank);
    const resG = approximateChannelRankSVD(tensor.G, tensor.width, tensor.height, rank);
    const resB = approximateChannelRankSVD(tensor.B, tensor.width, tensor.height, rank);

    compR = resR.data;
    compG = resG.data;
    compB = resB.data;
    rankUsed = resR.rankUsed;

    const totalE = resR.totalEnergy + resG.totalEnergy + resB.totalEnergy;
    const capE = resR.capturedEnergy + resG.capturedEnergy + resB.capturedEnergy;
    spectralEnergyPct = totalE > 0 ? Math.min(99.9, Number(((capE / totalE) * 100).toFixed(1))) : 99.0;
  }

  if (dctRetention < 0.98) {
    compR = applyBlockDctFiltering(compR, tensor.width, tensor.height, dctRetention);
    compG = applyBlockDctFiltering(compG, tensor.width, tensor.height, dctRetention);
    compB = applyBlockDctFiltering(compB, tensor.width, tensor.height, dctRetention);
  }

  const compressedTensor = {
    ...tensor,
    R: compR,
    G: compG,
    B: compB,
  };

  const encoded = await encodeTensorToOutput(compressedTensor, {
    format,
    quality,
  });

  const baselineBytes = tensor.originalBytes || encoded.bytes;
  const savedBytes = baselineBytes - encoded.bytes;
  const savedPercent =
    baselineBytes > 0
      ? Number((((baselineBytes - encoded.bytes) / baselineBytes) * 100).toFixed(1))
      : 0;

  return {
    tensor: compressedTensor,
    encoded,
    metrics: {
      rankUsed,
      dctRetention,
      spectralEnergyPct,
      format: encoded.format,
      quality,
      originalBytes: baselineBytes,
      originalSizeLabel: tensor.originalSizeLabel,
      compressedBytes: encoded.bytes,
      compressedSizeLabel: encoded.sizeLabel,
      savedBytes,
      savedPercent,
    },
  };
}
