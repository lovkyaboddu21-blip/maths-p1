/**
 * MatrixVision Stage 2: TRANSFORM (transform.js)
 * Pure JS Float32Array / Float64Array linear algebra for:
 *  - 2D Affine Matrix transformations (rotation, scale, shear, mirror)
 *  - 3x3 Homography DLT solver & inverse projective deskewing with bilinear interpolation
 */

function sampleBilinear(channel, width, height, sx, sy, background) {
  if (sx < 0 || sx > width - 1 || sy < 0 || sy > height - 1) {
    return background;
  }

  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const x1 = x0 + 1 < width ? x0 + 1 : x0;
  const y1 = y0 + 1 < height ? y0 + 1 : y0;

  const fx = sx - x0;
  const fy = sy - y0;
  const ix = 1 - fx;
  const iy = 1 - fy;

  const row0 = y0 * width;
  const row1 = y1 * width;

  const p00 = channel[row0 + x0];
  const p10 = channel[row0 + x1];
  const p01 = channel[row1 + x0];
  const p11 = channel[row1 + x1];

  return iy * (ix * p00 + fx * p10) + fy * (ix * p01 + fx * p11);
}

function multiply2x2(A, B) {
  return [
    [A[0][0] * B[0][0] + A[0][1] * B[1][0], A[0][0] * B[0][1] + A[0][1] * B[1][1]],
    [A[1][0] * B[0][0] + A[1][1] * B[1][0], A[1][0] * B[0][1] + A[1][1] * B[1][1]],
  ];
}

export function composeAffine2x2({
  matrix = null,
  angleDeg = 0,
  scale = 1,
  shearX = 0,
  shearY = 0,
  flipX = false,
  flipY = false,
} = {}) {
  if (
    Array.isArray(matrix) &&
    matrix.length === 2 &&
    Array.isArray(matrix[0]) &&
    Array.isArray(matrix[1])
  ) {
    return [
      [Number(matrix[0][0]) || 0, Number(matrix[0][1]) || 0],
      [Number(matrix[1][0]) || 0, Number(matrix[1][1]) || 0],
    ];
  }

  const rad = (Number(angleDeg) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const R = [
    [cos, -sin],
    [sin, cos],
  ];
  const Sh = [
    [1, Number(shearX) || 0],
    [Number(shearY) || 0, 1],
  ];
  const s = Math.max(0.25, Math.min(3.5, Number(scale) || 1));
  const Sc = [
    [flipX ? -s : s, 0],
    [0, flipY ? -s : s],
  ];

  return multiply2x2(Sc, multiply2x2(Sh, R));
}

export function invertAffine2x2(A) {
  const [[a, b], [c, d]] = A;
  const det = a * d - b * c;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-5) {
    const err = new Error('Transform geometry is singular and cannot be inverted.');
    err.statusCode = 400;
    throw err;
  }
  const invDet = 1 / det;
  return {
    det: Number(det.toFixed(4)),
    inv: new Float64Array([d * invDet, -b * invDet, -c * invDet, a * invDet]),
  };
}

/**
 * Applies centered 2D affine matrix transform via backward bilinear sampling.
 */
export function applyAffineTransform(tensor, options = {}) {
  const { width, height, R, G, B } = tensor;
  const matrix = composeAffine2x2(options);
  const { det, inv } = invertAffine2x2(matrix);

  const count = width * height;
  const outR = new Float32Array(count);
  const outG = new Float32Array(count);
  const outB = new Float32Array(count);

  const cx = (width - 1) * 0.5;
  const cy = (height - 1) * 0.5;
  const inv00 = inv[0];
  const inv01 = inv[1];
  const inv10 = inv[2];
  const inv11 = inv[3];

  const bgR = 248;
  const bgG = 247;
  const bgB = 243;

  for (let y = 0; y < height; y++) {
    const dy = y - cy;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const sx = cx + inv00 * dx + inv01 * dy;
      const sy = cy + inv10 * dx + inv11 * dy;

      const idx = rowOffset + x;
      outR[idx] = sampleBilinear(R, width, height, sx, sy, bgR);
      outG[idx] = sampleBilinear(G, width, height, sx, sy, bgG);
      outB[idx] = sampleBilinear(B, width, height, sx, sy, bgB);
    }
  }

  return {
    ...tensor,
    R: outR,
    G: outG,
    B: outB,
    transformMeta: {
      kind: 'affine2d',
      determinant: det,
      matrix,
    },
  };
}

/**
 * Solves 8x8 Direct Linear Transform system for mapping 4 destination corners -> 4 source corners.
 */
function solveHomography8x8(dstPts, srcPts) {
  const mat = Array.from({ length: 8 }, () => new Float64Array(9));

  for (let i = 0; i < 4; i++) {
    const [u, v] = dstPts[i];
    const [x, y] = srcPts[i];

    const r0 = i * 2;
    mat[r0][0] = u;
    mat[r0][1] = v;
    mat[r0][2] = 1;
    mat[r0][6] = -u * x;
    mat[r0][7] = -v * x;
    mat[r0][8] = x;

    const r1 = r0 + 1;
    mat[r1][3] = u;
    mat[r1][4] = v;
    mat[r1][5] = 1;
    mat[r1][6] = -u * y;
    mat[r1][7] = -v * y;
    mat[r1][8] = y;
  }

  // Gaussian elimination with partial pivoting
  for (let col = 0; col < 8; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(mat[col][col]);
    for (let r = col + 1; r < 8; r++) {
      const val = Math.abs(mat[r][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }

    if (maxAbs < 1e-9) {
      const err = new Error('Selected corner points are too narrow or collinear to straighten.');
      err.statusCode = 400;
      throw err;
    }

    if (pivotRow !== col) {
      const tmp = mat[col];
      mat[col] = mat[pivotRow];
      mat[pivotRow] = tmp;
    }

    const pivot = mat[col][col];
    for (let c = col; c < 9; c++) {
      mat[col][c] /= pivot;
    }

    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const factor = mat[r][col];
      if (factor === 0) continue;
      for (let c = col; c < 9; c++) {
        mat[r][c] -= factor * mat[col][c];
      }
    }
  }

  return new Float64Array([
    mat[0][8],
    mat[1][8],
    mat[2][8],
    mat[3][8],
    mat[4][8],
    mat[5][8],
    mat[6][8],
    mat[7][8],
    1.0,
  ]);
}

function clampCorners(srcCorners) {
  if (!Array.isArray(srcCorners) || srcCorners.length !== 4) {
    return [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
  }
  return srcCorners.map((pt) => [
    Math.max(0, Math.min(1, Number(pt?.[0] ?? 0))),
    Math.max(0, Math.min(1, Number(pt?.[1] ?? 0))),
  ]);
}

/**
 * Applies 3x3 homography perspective deskewing to straighten angled documents/buildings.
 */
export function applyPerspectiveDeskew(tensor, srcCornersNormalized, options = {}) {
  const { width, height, R, G, B } = tensor;
  const norm = clampCorners(srcCornersNormalized);

  const srcPts = norm.map(([nx, ny]) => [nx * (width - 1), ny * (height - 1)]);

  const topW = Math.hypot(srcPts[1][0] - srcPts[0][0], srcPts[1][1] - srcPts[0][1]);
  const botW = Math.hypot(srcPts[2][0] - srcPts[3][0], srcPts[2][1] - srcPts[3][1]);
  const leftH = Math.hypot(srcPts[3][0] - srcPts[0][0], srcPts[3][1] - srcPts[0][1]);
  const rightH = Math.hypot(srcPts[2][0] - srcPts[1][0], srcPts[2][1] - srcPts[1][1]);

  const estW = Math.max(topW, botW);
  const estH = Math.max(leftH, rightH);

  let outW = options.targetWidth || width;
  let outH = options.targetHeight || height;

  if (!options.keepInputDimensions && estW > 40 && estH > 40) {
    const ratio = estW / estH;
    const areaBudget = width * height;
    outW = Math.round(Math.sqrt(areaBudget * ratio));
    outH = Math.round(outW / Math.max(0.25, Math.min(4.0, ratio)));
    outW = Math.max(120, Math.min(960, outW));
    outH = Math.max(120, Math.min(960, outH));
  }

  const dstPts = [
    [0, 0],
    [outW - 1, 0],
    [outW - 1, outH - 1],
    [0, outH - 1],
  ];

  const H = solveHomography8x8(dstPts, srcPts);

  const outCount = outW * outH;
  const outR = new Float32Array(outCount);
  const outG = new Float32Array(outCount);
  const outB = new Float32Array(outCount);

  const [h0, h1, h2, h3, h4, h5, h6, h7] = H;
  const bgR = 248;
  const bgG = 247;
  const bgB = 243;

  for (let v = 0; v < outH; v++) {
    const h1v = h1 * v + h2;
    const h4v = h4 * v + h5;
    const h7v = h7 * v + 1.0;
    const rowOffset = v * outW;

    for (let u = 0; u < outW; u++) {
      const denom = h6 * u + h7v;
      const idx = rowOffset + u;

      if (Math.abs(denom) < 1e-7) {
        outR[idx] = bgR;
        outG[idx] = bgG;
        outB[idx] = bgB;
        continue;
      }

      const invD = 1 / denom;
      const sx = (h0 * u + h1v) * invD;
      const sy = (h3 * u + h4v) * invD;

      outR[idx] = sampleBilinear(R, width, height, sx, sy, bgR);
      outG[idx] = sampleBilinear(G, width, height, sx, sy, bgG);
      outB[idx] = sampleBilinear(B, width, height, sx, sy, bgB);
    }
  }

  return {
    ...tensor,
    R: outR,
    G: outG,
    B: outB,
    width: outW,
    height: outH,
    transformMeta: {
      kind: 'homography3x3',
      srcCornersNormalized: norm,
      homographyMatrix: [
        [H[0], H[1], H[2]],
        [H[3], H[4], H[5]],
        [H[6], H[7], H[8]],
      ],
    },
  };
}
