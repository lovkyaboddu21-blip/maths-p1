/**
 * MatrixVision Linear Algebra Engine — 4. 4-Point Perspective Homography
 * -------------------------------------------------------------------------
 * Rectifies a skewed quadrilateral defined by 4 normalized corner points
 * srcPts = [(X_k, Y_k)]_{k=0..3} onto canonical unit rectangle
 * dstPts = [(0,0), (1,0), (1,1), (0,1)].
 *
 * Projective transformation H ∈ ℝ^{3×3}:
 *
 *     [ u' ]   [ h0  h1  h2 ] [ x ]
 *     [ v' ] = [ h3  h4  h5 ] [ y ] ,   u = u'/w',  v = v'/w'
 *     [ w' ]   [ h6  h7   1 ] [ 1 ]
 *
 * Rewriting 4 correspondences produces the 8x8 linear system M * h = b,
 * solved explicitly via Least-Squares Normal Equations in mathjs:
 *
 *     h = (M^T * M)^(-1) * M^T * b
 *
 * We invert H (H^-1 = inv(H)) via mathjs and resample every target
 * pixel using backward projective mapping p_src ~ H^-1 * p_dst with
 * continuous bilinear interpolation.
 */

import { transpose, multiply, inv, det } from 'mathjs';
import { sampleBilinear } from './affineTransform.js';

export const CANONICAL_RECT = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/**
 * Solves M * h = b via Normal Equations h = (M^T * M)^(-1) * M^T * b using mathjs,
 * returning both forward homography H and inverse homography H^-1.
 */
export function solveHomographyNormalEquations(srcPts, dstPts = CANONICAL_RECT) {
  if (!Array.isArray(srcPts) || srcPts.length !== 4) {
    const err = new Error('Expected srcPts as an array of exactly 4 [x, y] coordinates.');
    err.statusCode = 400;
    throw err;
  }

  const M = [];
  const b = [];

  for (let k = 0; k < 4; k++) {
    const pt = srcPts[k];
    const x = Array.isArray(pt) ? Number(pt[0]) : Number(pt?.x);
    const y = Array.isArray(pt) ? Number(pt[1]) : Number(pt?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      const err = new Error(`Invalid corner point at index ${k}.`);
      err.statusCode = 400;
      throw err;
    }

    const [u, v] = dstPts[k];
    M.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);

    M.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const MT = transpose(M);
  const MTM = multiply(MT, M);

  const normalDet = det(MTM);
  if (!Number.isFinite(normalDet) || Math.abs(normalDet) < 1e-12) {
    const err = new Error(
      'Degenerate 4-point correspondence: collinear or collapsed corner pins cannot be rectified.'
    );
    err.statusCode = 400;
    throw err;
  }

  const MTMInv = inv(MTM);
  const MTb = multiply(MT, b);
  const h = multiply(MTMInv, MTb);

  const H = [
    [h[0], h[1], h[2]],
    [h[3], h[4], h[5]],
    [h[6], h[7], 1.0],
  ];

  const hDet = det(H);
  if (!Number.isFinite(hDet) || Math.abs(hDet) < 1e-10) {
    const err = new Error('Singular homography matrix H; inverse mapping undefined.');
    err.statusCode = 400;
    throw err;
  }

  const HInv = inv(H);
  return { H, HInv };
}

/**
 * Rectifies the 4-corner quadrilateral srcPts (normalized in [0, 1]^2)
 * onto the canonical rectangular frame using backward mapping H^-1 and
 * bilinear interpolation across R, G, B matrices.
 */
export function rectifyPerspective({ width, height, R, G, B }, srcPts) {
  const { H, HInv } = solveHomographyNormalEquations(srcPts, CANONICAL_RECT);

  const total = width * height;
  const outR = new Float32Array(total);
  const outG = new Float32Array(total);
  const outB = new Float32Array(total);

  const [[i00, i01, i02], [i10, i11, i12], [i20, i21, i22]] = HInv;
  const maxW = Math.max(width - 1, 1);
  const maxH = Math.max(height - 1, 1);

  for (let y = 0; y < height; y++) {
    const v = y / maxH;
    for (let x = 0; x < width; x++) {
      const u = x / maxW;

      // Backward projective mapping: p_src ~ H^-1 * [u, v, 1]^T
      const denom = i20 * u + i21 * v + i22;
      const idx = y * width + x;

      if (Math.abs(denom) < 1e-7) {
        outR[idx] = 249;
        outG[idx] = 248;
        outB[idx] = 245;
        continue;
      }

      const sx = ((i00 * u + i01 * v + i02) / denom) * maxW;
      const sy = ((i10 * u + i11 * v + i12) / denom) * maxH;

      outR[idx] = sampleBilinear(R, width, height, sx, sy, 249);
      outG[idx] = sampleBilinear(G, width, height, sx, sy, 248);
      outB[idx] = sampleBilinear(B, width, height, sx, sy, 245);
    }
  }

  return {
    width,
    height,
    R: outR,
    G: outG,
    B: outB,
    telemetry: {
      homographyMatrix: H.map((row) => row.map((v) => Number(v.toFixed(5)))),
      inverseMatrix: HInv.map((row) => row.map((v) => Number(v.toFixed(5)))),
      normalEquationsSolved: true,
    },
  };
}

export const applyPerspectiveRectification = rectifyPerspective;
