/**
 * MatrixVision Inpainting Engine (inpaint.js)
 * Pure JS Float32Array implementations of:
 *  - Capsule brush stroke rasterization with 1px anti-halo dilation
 *  - Morphological White Top-Hat semi-transparent watermark detector
 *  - Multi-scale Onion-Peel + Gauss-Seidel SOR Harmonic Diffusion (Laplace PDE)
 *  - Boundary high-pass texture grafting so repaired patches match surface grain
 */

function clampVal(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Rasterizes normalized brush strokes [{ points: [[nx, ny], ...], radius: nr }]
 * into a binary Uint8Array mask of size width * height, dilated by 1px to catch edge fringes.
 */
export function rasterizeStrokesToMask(width, height, strokes = []) {
  const count = width * height;
  const raw = new Uint8Array(count);
  if (!Array.isArray(strokes) || strokes.length === 0) return raw;

  for (const stroke of strokes) {
    const pts = stroke?.points;
    if (!Array.isArray(pts) || pts.length === 0) continue;

    const rPx = Math.max(3, Math.min(width * 0.25, (Number(stroke.radius) || 0.025) * width));
    const rSq = rPx * rPx;

    const stampDisk = (cx, cy) => {
      const xMin = Math.max(0, Math.floor(cx - rPx));
      const xMax = Math.min(width - 1, Math.ceil(cx + rPx));
      const yMin = Math.max(0, Math.floor(cy - rPx));
      const yMax = Math.min(height - 1, Math.ceil(cy + rPx));
      for (let y = yMin; y <= yMax; y++) {
        const dy = y - cy;
        const dySq = dy * dy;
        const row = y * width;
        for (let x = xMin; x <= xMax; x++) {
          const dx = x - cx;
          if (dx * dx + dySq <= rSq) {
            raw[row + x] = 1;
          }
        }
      }
    };

    for (let i = 0; i < pts.length; i++) {
      const x0 = pts[i][0] * width;
      const y0 = pts[i][1] * height;
      stampDisk(x0, y0);
      if (i + 1 < pts.length) {
        const x1 = pts[i + 1][0] * width;
        const y1 = pts[i + 1][1] * height;
        const dist = Math.hypot(x1 - x0, y1 - y0);
        const steps = Math.max(1, Math.ceil(dist / Math.max(1.5, rPx * 0.35)));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          stampDisk(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
        }
      }
    }
  }

  // Close small interior pinholes inside fast scribbles (dilate 3x, erode 1x => fills up to 6px gaps + 2px border)
  const dilateMask = (src) => {
    const out = new Uint8Array(src);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const idx = row + x;
        if (src[idx]) continue;
        if (
          (x > 0 && src[idx - 1]) ||
          (x + 1 < width && src[idx + 1]) ||
          (y > 0 && src[idx - width]) ||
          (y + 1 < height && src[idx + width])
        ) {
          out[idx] = 1;
        }
      }
    }
    return out;
  };
  const erodeMask = (src) => {
    const out = new Uint8Array(src);
    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const idx = row + x;
        if (!src[idx]) continue;
        if (!src[idx - 1] || !src[idx + 1] || !src[idx - width] || !src[idx + width]) {
          out[idx] = 0;
        }
      }
    }
    return out;
  };

  let closed = dilateMask(dilateMask(dilateMask(raw)));
  closed = erodeMask(closed);
  return closed;
}

function separableMinMax1D(src, width, height, radius, isMax) {
  const tmp = new Float32Array(width * height);
  const out = new Float32Array(width * height);

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      let acc = src[row + x0];
      if (isMax) {
        for (let k = x0 + 1; k <= x1; k++) {
          if (src[row + k] > acc) acc = src[row + k];
        }
      } else {
        for (let k = x0 + 1; k <= x1; k++) {
          if (src[row + k] < acc) acc = src[row + k];
        }
      }
      tmp[row + x] = acc;
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let acc = tmp[y0 * width + x];
      if (isMax) {
        for (let ky = y0 + 1; ky <= y1; ky++) {
          const val = tmp[ky * width + x];
          if (val > acc) acc = val;
        }
      } else {
        for (let ky = y0 + 1; ky <= y1; ky++) {
          const val = tmp[ky * width + x];
          if (val < acc) acc = val;
        }
      }
      out[row + x] = acc;
    }
  }
  return out;
}

/**
 * Morphological White Top-Hat detector for thin bright/neutral semi-transparent watermarks.
 */
export function detectFaintWatermarkMask(tensor, sensitivity = 1.0) {
  const { width, height, R, G, B } = tensor;
  const count = width * height;
  const Y = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    Y[i] = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
  }

  const minDim = Math.min(width, height);
  const radius = Math.max(4, Math.min(10, Math.round(minDim * 0.008)));
  const eroded = separableMinMax1D(Y, width, height, radius, false);
  const opening = separableMinMax1D(eroded, width, height, radius, true);

  // Larger morphological top-hat pass specifically to catch corner logo/star badges
  const cornerRadius = Math.max(18, Math.min(44, Math.round(minDim * 0.055)));
  const cornerEroded = separableMinMax1D(Y, width, height, cornerRadius, false);
  const cornerOpening = separableMinMax1D(cornerEroded, width, height, cornerRadius, true);

  const thresh = Math.max(20, Math.round(44 - sensitivity * 12));
  const cornerThresh = Math.max(12, Math.round(28 - sensitivity * 10));
  const cornerXLo = Math.floor(width * 0.22);
  const cornerXHi = Math.floor(width * 0.78);
  const cornerYLo = Math.floor(height * 0.22);
  const cornerYHi = Math.floor(height * 0.78);

  const raw = new Uint8Array(count);
  let hits = 0;

  for (let y = 0; y < height; y++) {
    const inCornerY = y < cornerYLo || y >= cornerYHi;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      const lum = Y[i];
      const mx = Math.max(R[i], G[i], B[i]);
      const mn = Math.min(R[i], G[i], B[i]);
      const chroma = mx - mn;

      const topHat = lum - opening[i];
      if (topHat >= thresh && lum >= 155 && (chroma < 24 || topHat >= thresh + 28)) {
        raw[i] = 1;
        hits++;
        continue;
      }

      if (inCornerY && (x < cornerXLo || x >= cornerXHi)) {
        const cornerTopHat = lum - cornerOpening[i];
        if (cornerTopHat >= cornerThresh && lum >= 48 && (chroma < 38 || cornerTopHat >= cornerThresh + 18)) {
          raw[i] = 1;
          hits++;
        }
      }
    }
  }

  // Dilate by 3-4px (closing pinholes inside stars/badges) so anti-aliased edge halos vanish cleanly
  let mask = new Uint8Array(raw);
  if (hits > 0 && hits < count * 0.45) {
    const passes = hits < count * 0.16 ? 4 : 2;
    let cur = raw;
    for (let p = 0; p < passes; p++) {
      const next = new Uint8Array(cur);
      for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
          const idx = row + x;
          if (cur[idx]) continue;
          if (
            (x > 0 && cur[idx - 1]) ||
            (x + 1 < width && cur[idx + 1]) ||
            (y > 0 && cur[idx - width]) ||
            (y + 1 < height && cur[idx + width])
          ) {
            next[idx] = 1;
          }
        }
      }
      cur = next;
    }
    mask = cur;
  } else if (hits >= count * 0.45) {
    mask.fill(0);
  }
  return mask;
}

function onionSeedMasked(R, G, B, width, height, mask) {
  const count = width * height;
  const dist = new Int32Array(count);
  const seedIdx = new Int32Array(count);
  const maskedIndices = [];

  for (let i = 0; i < count; i++) {
    dist[i] = mask[i] ? -1 : 0;
    seedIdx[i] = mask[i] ? -1 : i;
  }

  // BFS outward from all unmasked boundary pixels directly adjacent to mask
  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      if (dist[idx] !== -1) continue;
      let anchor = -1;
      if (x > 0 && dist[idx - 1] === 0) anchor = idx - 1;
      else if (x + 1 < width && dist[idx + 1] === 0) anchor = idx + 1;
      else if (y > 0 && dist[idx - width] === 0) anchor = idx - width;
      else if (y + 1 < height && dist[idx + width] === 0) anchor = idx + width;
      if (anchor !== -1) {
        dist[idx] = 1;
        seedIdx[idx] = anchor;
        queue[tail++] = idx;
      }
    }
  }

  const dxArr = [-1, 1, 0, 0, -1, 1, -1, 1];
  const dyArr = [0, 0, -1, 1, -1, -1, 1, 1];
  const wArr = [1, 1, 1, 1, 0.7, 0.7, 0.7, 0.7];

  while (head < tail) {
    const idx = queue[head++];
    maskedIndices.push(idx);
    const x = idx % width;
    const y = (idx - x) / width;
    const d = dist[idx];

    let sR = 0;
    let sG = 0;
    let sB = 0;
    let wSum = 0;

    for (let k = 0; k < 8; k++) {
      const nx = x + dxArr[k];
      const ny = y + dyArr[k];
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const nIdx = ny * width + nx;
      const nd = dist[nIdx];
      if (nd === -1) {
        dist[nIdx] = d + 1;
        seedIdx[nIdx] = seedIdx[idx];
        queue[tail++] = nIdx;
      } else if (nd < d) {
        const w = wArr[k];
        sR += R[nIdx] * w;
        sG += G[nIdx] * w;
        sB += B[nIdx] * w;
        wSum += w;
      }
    }

    if (wSum > 0) {
      R[idx] = sR / wSum;
      G[idx] = sG / wSum;
      B[idx] = sB / wSum;
    }
  }

  return { maskedIndices, dist, seedIdx };
}

function solveHarmonicMultiscale(R, G, B, width, height, mask, depth = 0) {
  const { maskedIndices, dist, seedIdx } = onionSeedMasked(R, G, B, width, height, mask);
  if (maskedIndices.length === 0) return { maskedIndices, dist, seedIdx };

  // Coarse pyramid initialization for larger masked zones
  if (depth < 4 && maskedIndices.length > 260 && width >= 48 && height >= 48) {
    const cw = Math.max(16, Math.floor(width / 2));
    const ch = Math.max(16, Math.floor(height / 2));
    const cCount = cw * ch;
    const cR = new Float32Array(cCount);
    const cG = new Float32Array(cCount);
    const cB = new Float32Array(cCount);
    const cMask = new Uint8Array(cCount);

    for (let cy = 0; cy < ch; cy++) {
      const sy = Math.min(height - 1, cy * 2);
      const sRow = sy * width;
      const cRow = cy * cw;
      for (let cx = 0; cx < cw; cx++) {
        const sx = Math.min(width - 1, cx * 2);
        const sIdx = sRow + sx;
        const cIdx = cRow + cx;
        cR[cIdx] = R[sIdx];
        cG[cIdx] = G[sIdx];
        cB[cIdx] = B[sIdx];
        cMask[cIdx] = mask[sIdx];
      }
    }

    solveHarmonicMultiscale(cR, cG, cB, cw, ch, cMask, depth + 1);

    // Prolong coarse estimate onto fine masked pixels
    for (let m = 0; m < maskedIndices.length; m++) {
      const idx = maskedIndices[m];
      const x = idx % width;
      const y = (idx - x) / width;
      const cx = Math.min(cw - 1, x >> 1);
      const cy = Math.min(ch - 1, y >> 1);
      const cIdx = cy * cw + cx;
      R[idx] = cR[cIdx];
      G[idx] = cG[cIdx];
      B[idx] = cB[cIdx];
    }
  }

  // Gauss-Seidel SOR sweeps solving discrete Laplace equation (Delta u = 0)
  const omega = 1.66;
  const sweeps = depth === 0 ? 34 : 26;
  const oneMinusOmega = 1 - omega;

  for (let s = 0; s < sweeps; s++) {
    for (let m = 0; m < maskedIndices.length; m++) {
      const idx = maskedIndices[m];
      const x = idx % width;
      const y = (idx - x) / width;
      const l = x > 0 ? idx - 1 : idx;
      const r = x + 1 < width ? idx + 1 : idx;
      const u = y > 0 ? idx - width : idx;
      const d = y + 1 < height ? idx + width : idx;

      const avgR = 0.25 * (R[l] + R[r] + R[u] + R[d]);
      const avgG = 0.25 * (G[l] + G[r] + G[u] + G[d]);
      const avgB = 0.25 * (B[l] + B[r] + B[u] + B[d]);

      R[idx] = oneMinusOmega * R[idx] + omega * avgR;
      G[idx] = oneMinusOmega * G[idx] + omega * avgG;
      B[idx] = oneMinusOmega * B[idx] + omega * avgB;
    }
  }

  return { maskedIndices, dist, seedIdx };
}

/**
 * Adds subtle local-contrast micro-grain matched to surrounding border texture
 * onto the smooth harmonic fill, avoiding flat patches or radial arc artifacts.
 */
function graftBoundaryTexture(outR, outG, outB, origR, origG, origB, width, height, mask, solveInfo) {
  const { maskedIndices, seedIdx } = solveInfo;
  if (maskedIndices.length === 0) return;

  let energySum = 0;
  let energyCount = 0;
  const step = Math.max(1, Math.floor(maskedIndices.length / 400));
  for (let m = 0; m < maskedIndices.length; m += step) {
    const bIdx = seedIdx[maskedIndices[m]];
    if (bIdx < 0) continue;
    const bx = bIdx % width;
    const by = (bIdx - bx) / width;
    if (bx < 1 || bx >= width - 1 || by < 1 || by >= height - 1) continue;
    const avg =
      0.25 *
      (origR[bIdx - 1] + origR[bIdx + 1] + origR[bIdx - width] + origR[bIdx + width]);
    energySum += Math.abs(origR[bIdx] - avg);
    energyCount++;
  }

  const grainAmp = energyCount > 0 ? Math.min(4.5, (energySum / energyCount) * 0.55) : 1.5;
  if (grainAmp < 0.35) return;

  for (let m = 0; m < maskedIndices.length; m++) {
    const idx = maskedIndices[m];
    const x = idx % width;
    const y = (idx - x) / width;
    const h = (((x * 374761393 + y * 668265263) ^ 0x5bf03635) >>> 0) / 4294967295;
    const delta = (h - 0.5) * 2 * grainAmp;
    outR[idx] = clampVal(outR[idx] + delta);
    outG[idx] = clampVal(outG[idx] + delta);
    outB[idx] = clampVal(outB[idx] + delta);
  }
}

/**
 * Executes brush-based or automatic matrix inpainting to clean watermarks, spots, and overlays.
 */
export function applyInpaintStage(tensor, options = {}) {
  const { width, height, R, G, B } = tensor;
  const mode = String(options.mode || 'brush').toLowerCase();
  const strokes = Array.isArray(options.strokes) ? options.strokes : [];

  const mask =
    mode === 'auto'
      ? detectFaintWatermarkMask(tensor, Number(options.sensitivity ?? 1.0))
      : rasterizeStrokesToMask(width, height, strokes);

  let maskedCount = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) maskedCount++;
  }

  if (maskedCount === 0) {
    return {
      ...tensor,
      inpaintMeta: {
        mode,
        maskedPixels: 0,
        maskedPct: 0,
      },
    };
  }

  const outR = new Float32Array(R);
  const outG = new Float32Array(G);
  const outB = new Float32Array(B);

  const solveInfo = solveHarmonicMultiscale(outR, outG, outB, width, height, mask, 0);
  graftBoundaryTexture(outR, outG, outB, R, G, B, width, height, mask, solveInfo);
  const { maskedIndices } = solveInfo;

  for (let m = 0; m < maskedIndices.length; m++) {
    const idx = maskedIndices[m];
    outR[idx] = clampVal(outR[idx]);
    outG[idx] = clampVal(outG[idx]);
    outB[idx] = clampVal(outB[idx]);
  }

  return {
    ...tensor,
    R: outR,
    G: outG,
    B: outB,
    inpaintMeta: {
      mode,
      maskedPixels: maskedIndices.length,
      maskedPct: Number(((maskedIndices.length / Math.max(1, width * height)) * 100).toFixed(2)),
    },
  };
}
