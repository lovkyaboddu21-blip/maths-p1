/**
 * MatrixVision Linear Algebra Engine — 2. Affine Matrix Transformations
 * -------------------------------------------------------------------------
 * Models linear image warping (scale, rotation, reflection, shear) via a
 * 2x2 transformation matrix A centered around image midpoint (W/2, H/2):
 *
 *         [ a   b ]
 *     A = [ c   d ]
 *
 * Explicit Determinant:
 *     det(A) = a*d - b*c
 *
 * Singularity Guard:
 *     If |det(A)| < 1e-6, A collapses 2D area to 1D/0D and A^-1 does not exist.
 *
 * Explicit Matrix Inverse:
 *               1      [  d  -b ]
 *     A^-1 = --------  [ -c   a ]
 *             det(A)
 *
 * Backward Coordinate Mapping (eliminates target-grid holes):
 *     v_src = A^-1 (v_dst - c_mid) + c_mid
 * evaluated with continuous bilinear interpolation on R, G, B matrices.
 */

const SINGULARITY_EPSILON = 1e-6;

function normalizeZero(val) {
  return Object.is(val, -0) ? 0 : val;
}

/**
 * Validates that matrix2x2 is a 2x2 array of finite numbers.
 */
function validateMatrix2x2(matrix) {
  if (
    !Array.isArray(matrix) ||
    matrix.length !== 2 ||
    !Array.isArray(matrix[0]) ||
    !Array.isArray(matrix[1]) ||
    matrix[0].length !== 2 ||
    matrix[1].length !== 2
  ) {
    const err = new Error('Expected a valid 2x2 numeric matrix [[a, b], [c, d]].');
    err.statusCode = 400;
    throw err;
  }

  const parsed = matrix.map((row) =>
    row.map((v) => {
      const n = Number(v);
      if (!Number.isFinite(n)) {
        const err = new Error('All entries of matrix 2x2 must be finite numbers.');
        err.statusCode = 400;
        throw err;
      }
      return n;
    })
  );
  return parsed;
}

/**
 * Computes explicit determinant det(A) = a*d - b*c.
 */
export function computeDeterminant2x2(matrix) {
  const [[a, b], [c, d]] = validateMatrix2x2(matrix);
  return a * d - b * c;
}

/**
 * Computes explicit 2x2 matrix inverse A^-1 = (1/det(A)) * [[d, -b], [-c, a]].
 * Throws HTTP 400 error if |det(A)| < 1e-6.
 */
export function invertMatrix2x2(matrix) {
  const valid = validateMatrix2x2(matrix);
  const [[a, b], [c, d]] = valid;
  const det = a * d - b * c;

  if (Math.abs(det) < SINGULARITY_EPSILON) {
    const err = new Error(
      `Singular 2x2 matrix: |det(A)| = ${Math.abs(det).toExponential(3)} < 1e-6; inverse mapping does not exist.`
    );
    err.statusCode = 400;
    throw err;
  }

  const invDet = 1.0 / det;
  return {
    matrix: valid,
    determinant: det,
    inverse: [
      [normalizeZero(d * invDet), normalizeZero(-b * invDet)],
      [normalizeZero(-c * invDet), normalizeZero(a * invDet)],
    ],
  };
}

/**
 * Bilinear interpolation at floating-point coordinate (x, y) in H x W matrix M.
 */
export function sampleBilinear(M, width, height, x, y, fill = 248) {
  if (x < 0 || x > width - 1 || y < 0 || y > height - 1) {
    return fill;
  }

  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);

  const fx = x - x0;
  const fy = y - y0;
  const invFx = 1.0 - fx;
  const invFy = 1.0 - fy;

  return (
    M[y0 * width + x0] * invFx * invFy +
    M[y0 * width + x1] * fx * invFy +
    M[y1 * width + x0] * invFx * fy +
    M[y1 * width + x1] * fx * fy
  );
}

/**
 * Applies centered backward affine mapping v_src = A^-1 (v_dst - (W/2, H/2)) + (W/2, H/2)
 * with optional localized radial bend around tactile cursor anchor.
 */
export function applyAffineTransform(
  { width, height, R, G, B },
  matrix2x2 = [
    [1, 0],
    [0, 1],
  ],
  options = {}
) {
  const { matrix, determinant, inverse } = invertMatrix2x2(matrix2x2);
  const [[invA, invB], [invC, invD]] = inverse;

  const { bend = 0, pointerX = 0.5, pointerY = 0.5 } = options;

  const total = width * height;
  const outR = new Float32Array(total);
  const outG = new Float32Array(total);
  const outB = new Float32Array(total);

  const cx = width * 0.5;
  const cy = height * 0.5;
  const px = pointerX * width;
  const py = pointerY * height;
  const radius = Math.max(width, height) * 0.36;
  const radiusSq = radius * radius;

  for (let y = 0; y < height; y++) {
    const dyCenter = y - cy;
    for (let x = 0; x < width; x++) {
      const dxCenter = x - cx;

      // Backward linear map: v_src = A^-1 * (v_dst - center) + center
      let sx = invA * dxCenter + invB * dyCenter + cx;
      let sy = invC * dxCenter + invD * dyCenter + cy;

      if (Math.abs(bend) > 1e-4) {
        const dxp = sx - px;
        const dyp = sy - py;
        const distSq = dxp * dxp + dyp * dyp;
        const falloff = Math.exp(-distSq / (radiusSq * 0.65));
        sx -= dxp * bend * 0.32 * falloff;
        sy -= dyp * bend * 0.32 * falloff;
      }

      const idx = y * width + x;
      outR[idx] = sampleBilinear(R, width, height, sx, sy, 250);
      outG[idx] = sampleBilinear(G, width, height, sx, sy, 249);
      outB[idx] = sampleBilinear(B, width, height, sx, sy, 246);
    }
  }

  const roundedInv = inverse.map((row) =>
    row.map((v) => normalizeZero(Number(v.toFixed(6))))
  );

  return {
    width,
    height,
    R: outR,
    G: outG,
    B: outB,
    telemetry: {
      matrix,
      determinant: normalizeZero(Number(determinant.toFixed(6))),
      inverseMatrix: roundedInv,
    },
  };
}
