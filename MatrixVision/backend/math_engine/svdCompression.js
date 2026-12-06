/**
 * MatrixVision Linear Algebra Engine — 5. SVD Rank-k Image Compression
 * -------------------------------------------------------------------------
 * Factorizes each color channel matrix A ∈ ℝ^{H × W} into singular triplets:
 *
 *     A = U Σ V^T = sum_{i=1}^{r} σ_i u_i v_i^T
 *
 * Extracted per channel via Power Iteration with Hotelling Deflation:
 *   1. Initialize residual matrix E = A.
 *   2. For i = 1 .. k:
 *        Iterate u ← E v / ||E v||_2,  v ← E^T u / ||E^T u||_2
 *        Singular value σ_i = u^T E v
 *        Deflate residual: E ← E - σ_i u v^T
 *   3. Accumulate rank-k reconstruction:
 *        A_k = sum_{i=1}^{k} σ_i u_i v_i^T
 *
 * Reports Frobenius norm reconstruction error:
 *     ||A - A_k||_F = sqrt( sum_{r,c} (A[r,c] - A_k[r,c])^2 )
 * Visual Fidelity Score (percentage similarity):
 *     100 * (1 - ||A - A_k||_F / ||A||_F)
 */

function norm2(vec) {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) {
    sum += vec[i] * vec[i];
  }
  return Math.sqrt(sum);
}

/**
 * Extracts top-k singular triplets (σ_i, u_i, v_i) via Power Iteration
 * with Hotelling Deflation on matrix A ∈ ℝ^{rows × cols}.
 */
function svdChannelPowerDeflation(A, rows, cols, rank) {
  const total = rows * cols;
  const residual = new Float32Array(A);
  const reconstructed = new Float32Array(total);
  const singularValues = [];

  const u = new Float32Array(rows);
  const v = new Float32Array(cols);
  const uNext = new Float32Array(rows);
  const vNext = new Float32Array(cols);

  const effectiveRank = Math.max(1, Math.min(rank, Math.min(rows, cols)));

  for (let r = 0; r < effectiveRank; r++) {
    let initSum = 0;
    for (let j = 0; j < cols; j++) {
      let colEnergy = 0;
      for (let i = 0; i < rows; i++) {
        colEnergy += Math.abs(residual[i * cols + j]);
      }
      const val = colEnergy + 1e-3 * Math.cos((r + 1) * (j + 1));
      v[j] = val;
      initSum += val * val;
    }

    const initNorm = Math.sqrt(initSum);
    if (initNorm < 1e-9) {
      singularValues.push(0);
      continue;
    }
    for (let j = 0; j < cols; j++) v[j] /= initNorm;

    for (let iter = 0; iter < 10; iter++) {
      for (let i = 0; i < rows; i++) {
        const rowOff = i * cols;
        let acc = 0;
        for (let j = 0; j < cols; j++) {
          acc += residual[rowOff + j] * v[j];
        }
        uNext[i] = acc;
      }

      const uNorm = norm2(uNext);
      if (uNorm < 1e-9) break;
      const invUNorm = 1.0 / uNorm;
      for (let i = 0; i < rows; i++) u[i] = uNext[i] * invUNorm;

      vNext.fill(0);
      for (let i = 0; i < rows; i++) {
        const ui = u[i];
        const rowOff = i * cols;
        for (let j = 0; j < cols; j++) {
          vNext[j] += residual[rowOff + j] * ui;
        }
      }

      const vNorm = norm2(vNext);
      if (vNorm < 1e-9) break;
      const invVNorm = 1.0 / vNorm;

      let diffSq = 0;
      for (let j = 0; j < cols; j++) {
        const nextVal = vNext[j] * invVNorm;
        const d = nextVal - v[j];
        diffSq += d * d;
        v[j] = nextVal;
      }
      if (iter >= 3 && diffSq < 1e-6) break;
    }

    let sigma = 0;
    for (let i = 0; i < rows; i++) {
      const rowOff = i * cols;
      let rowDot = 0;
      for (let j = 0; j < cols; j++) {
        rowDot += residual[rowOff + j] * v[j];
      }
      sigma += u[i] * rowDot;
    }

    singularValues.push(Number(sigma.toFixed(2)));
    if (Math.abs(sigma) < 1e-7) break;

    for (let i = 0; i < rows; i++) {
      const su = sigma * u[i];
      const rowOff = i * cols;
      for (let j = 0; j < cols; j++) {
        const outer = su * v[j];
        residual[rowOff + j] -= outer;
        reconstructed[rowOff + j] += outer;
      }
    }
  }

  let errSq = 0;
  let origSq = 0;
  for (let idx = 0; idx < total; idx++) {
    const diff = A[idx] - reconstructed[idx];
    errSq += diff * diff;
    origSq += A[idx] * A[idx];
    if (reconstructed[idx] < 0) reconstructed[idx] = 0;
    else if (reconstructed[idx] > 255) reconstructed[idx] = 255;
  }

  return {
    reconstructed,
    singularValues,
    frobeniusErrorSq: errSq,
    originalFrobeniusSq: origSq,
  };
}

/**
 * Reconstructs rank-k RGB approximation and reports singular values,
 * Frobenius norm error, visual fidelity score, and compression percentage.
 */
export function compressChannelSVD({ width, height, R, G, B }, rank = 18) {
  const maxRank = Math.min(width, height);
  const k = Math.max(1, Math.min(Math.round(Number(rank) || 18), maxRank));

  const resR = svdChannelPowerDeflation(R, height, width, k);
  const resG = svdChannelPowerDeflation(G, height, width, k);
  const resB = svdChannelPowerDeflation(B, height, width, k);

  const totalErrSq = resR.frobeniusErrorSq + resG.frobeniusErrorSq + resB.frobeniusErrorSq;
  const totalOrigSq =
    resR.originalFrobeniusSq + resG.originalFrobeniusSq + resB.originalFrobeniusSq;

  const frobeniusError = Math.sqrt(totalErrSq);
  const relativeErrorPercent =
    totalOrigSq > 0 ? (frobeniusError / Math.sqrt(totalOrigSq)) * 100 : 0;
  const visualFidelityScore = Math.max(
    0,
    Math.min(100, Number((100 - relativeErrorPercent).toFixed(1)))
  );

  const originalScalars = 3 * width * height;
  const compressedScalars = 3 * k * (height + width + 1);
  const compressionRatio = compressedScalars / Math.max(originalScalars, 1);
  const compressionPercent = Math.max(0, (1 - compressionRatio) * 100);

  const singularValues = Array.from({ length: k }, (_, i) =>
    Number(
      (
        ((resR.singularValues[i] ?? 0) +
          (resG.singularValues[i] ?? 0) +
          (resB.singularValues[i] ?? 0)) /
        3
      ).toFixed(2)
    )
  );

  return {
    width,
    height,
    R: resR.reconstructed,
    G: resG.reconstructed,
    B: resB.reconstructed,
    telemetry: {
      rank: k,
      maxRank,
      singularValues,
      frobeniusError: Number(frobeniusError.toFixed(2)),
      relativeErrorPercent: Number(relativeErrorPercent.toFixed(2)),
      visualFidelityScore,
      compressionPercent: Number(compressionPercent.toFixed(1)),
      storageRatio: Number(compressionRatio.toFixed(4)),
    },
  };
}

export const applySvdCompression = compressChannelSVD;
