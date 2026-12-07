/**
 * MatrixVision Stage 3: ENHANCE (enhance.js)
 * Pure JS Float32Array implementations of:
 *  - 2D spatial convolution kernels (sharpen, Gaussian denoise, Sobel, Laplacian)
 *  - Luminance percentile histogram contrast normalization
 *  - Scan cleanup & architectural line-art extraction presets
 */

const KERNEL_3X3 = {
  gaussian: [
    1 / 16, 2 / 16, 1 / 16,
    2 / 16, 4 / 16, 2 / 16,
    1 / 16, 2 / 16, 1 / 16,
  ],
  sharpen: [
    0, -1, 0,
    -1, 5, -1,
    0, -1, 0,
  ],
  laplacian4: [
    0, -1, 0,
    -1, 4, -1,
    0, -1, 0,
  ],
  laplacian8: [
    -1, -1, -1,
    -1, 8, -1,
    -1, -1, -1,
  ],
  sobelX: [
    -1, 0, 1,
    -2, 0, 2,
    -1, 0, 1,
  ],
  sobelY: [
    -1, -2, -1,
    0, 0, 0,
    1, 2, 1,
  ],
  emboss: [
    -2, -1, 0,
    -1, 1, 1,
    0, 1, 2,
  ],
};

function clampVal(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Convolves a single planar Float32Array channel with a 3x3 kernel using replicate borders.
 */
export function convolveChannel3x3(src, width, height, kernel) {
  const out = new Float32Array(width * height);
  const k0 = kernel[0], k1 = kernel[1], k2 = kernel[2];
  const k3 = kernel[3], k4 = kernel[4], k5 = kernel[5];
  const k6 = kernel[6], k7 = kernel[7], k8 = kernel[8];

  for (let y = 0; y < height; y++) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y + 1 < height ? y + 1 : height - 1;
    const r0 = ym1 * width;
    const r1 = y * width;
    const r2 = yp1 * width;

    for (let x = 0; x < width; x++) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x + 1 < width ? x + 1 : width - 1;

      out[r1 + x] =
        k0 * src[r0 + xm1] +
        k1 * src[r0 + x] +
        k2 * src[r0 + xp1] +
        k3 * src[r1 + xm1] +
        k4 * src[r1 + x] +
        k5 * src[r1 + xp1] +
        k6 * src[r2 + xm1] +
        k7 * src[r2 + x] +
        k8 * src[r2 + xp1];
    }
  }
  return out;
}

/**
 * Computes perceptual luminance plane Y = 0.2126*R + 0.7152*G + 0.0722*B.
 */
export function computeLuminancePlane(tensor) {
  const count = tensor.width * tensor.height;
  const Y = new Float32Array(count);
  const { R, G, B } = tensor;
  for (let i = 0; i < count; i++) {
    Y[i] = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
  }
  return Y;
}

/**
 * Histogram-based percentile contrast normalization preserving hue proportions.
 */
export function normalizeHistogramContrast(tensor, options = {}) {
  const { width, height, R, G, B } = tensor;
  const count = width * height;
  const lowPct = Math.max(0.001, Math.min(0.15, Number(options.lowPercentile ?? 0.015)));
  const highPct = Math.max(0.85, Math.min(0.999, Number(options.highPercentile ?? 0.985)));
  const gamma = Math.max(0.45, Math.min(1.6, Number(options.gamma ?? 1.0)));

  const Y = computeLuminancePlane(tensor);
  const hist = new Uint32Array(256);
  for (let i = 0; i < count; i++) {
    const bin = Math.min(255, Math.max(0, Math.round(Y[i])));
    hist[bin]++;
  }

  const lowTarget = count * lowPct;
  const highTarget = count * highPct;

  let accum = 0;
  let yLow = 0;
  let yHigh = 255;
  let foundLow = false;

  for (let b = 0; b < 256; b++) {
    accum += hist[b];
    if (!foundLow && accum >= lowTarget) {
      yLow = b;
      foundLow = true;
    }
    if (accum >= highTarget) {
      yHigh = b;
      break;
    }
  }

  const span = Math.max(12, yHigh - yLow);
  const invSpan = 1 / span;

  const outR = new Float32Array(count);
  const outG = new Float32Array(count);
  const outB = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const lum = Y[i];
    let norm = (lum - yLow) * invSpan;
    if (norm < 0) norm = 0;
    else if (norm > 1) norm = 1;

    const targetLum = Math.pow(norm, gamma) * 255;
    if (lum < 3) {
      const lift = targetLum * 0.25;
      outR[i] = clampVal(R[i] + lift);
      outG[i] = clampVal(G[i] + lift);
      outB[i] = clampVal(B[i] + lift);
    } else {
      const ratio = targetLum / lum;
      outR[i] = clampVal(R[i] * ratio);
      outG[i] = clampVal(G[i] * ratio);
      outB[i] = clampVal(B[i] * ratio);
    }
  }

  return {
    ...tensor,
    R: outR,
    G: outG,
    B: outB,
    enhanceMeta: {
      kind: 'contrast_normalize',
      yLow,
      yHigh,
    },
  };
}

/**
 * Interactive linear-algebra tone & color grading:
 * brightness shift, contrast slope scaling, chromaticity saturation, sharpen, and denoise.
 */
export function applyToneAdjustments(tensor, opts = {}) {
  const brightness = Math.max(-80, Math.min(80, Number(opts.brightness ?? 0)));
  const contrast = Math.max(-50, Math.min(80, Number(opts.contrast ?? 0)));
  const saturation = Math.max(0, Math.min(2.2, Number(opts.saturation ?? 1.0)));
  const sharpness = Math.max(0, Math.min(1.6, Number(opts.sharpness ?? 0)));
  const denoise = Math.max(0, Math.min(1.2, Number(opts.denoise ?? 0)));
  const autoLevels = opts.autoLevels === true || opts.autoLevels === 'true';

  let working = autoLevels
    ? normalizeHistogramContrast(tensor, { lowPercentile: 0.015, highPercentile: 0.985, gamma: 0.96 })
    : tensor;

  const { width, height } = working;
  const count = width * height;
  let curR = new Float32Array(working.R);
  let curG = new Float32Array(working.G);
  let curB = new Float32Array(working.B);

  // 1. Optional Gaussian smoothing pass
  if (denoise > 0.04) {
    const sR = convolveChannel3x3(curR, width, height, KERNEL_3X3.gaussian);
    const sG = convolveChannel3x3(curG, width, height, KERNEL_3X3.gaussian);
    const sB = convolveChannel3x3(curB, width, height, KERNEL_3X3.gaussian);
    const mix = Math.min(1.0, denoise);
    const inv = 1 - mix;
    for (let i = 0; i < count; i++) {
      curR[i] = inv * curR[i] + mix * sR[i];
      curG[i] = inv * curG[i] + mix * sG[i];
      curB[i] = inv * curB[i] + mix * sB[i];
    }
  }

  // 2. Brightness + Contrast + Saturation point-wise matrix transforms
  const cFactor = (259 * (contrast + 255)) / (255 * (259 - Math.min(250, contrast)));
  const bOffset = brightness * 1.35;

  for (let i = 0; i < count; i++) {
    let r = cFactor * (curR[i] + bOffset - 128) + 128;
    let g = cFactor * (curG[i] + bOffset - 128) + 128;
    let b = cFactor * (curB[i] + bOffset - 128) + 128;

    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = luma + saturation * (r - luma);
    g = luma + saturation * (g - luma);
    b = luma + saturation * (b - luma);

    curR[i] = clampVal(r);
    curG[i] = clampVal(g);
    curB[i] = clampVal(b);
  }

  // 3. Optional crisp edge sharpening pass
  if (sharpness > 0.04) {
    const kR = convolveChannel3x3(curR, width, height, KERNEL_3X3.sharpen);
    const kG = convolveChannel3x3(curG, width, height, KERNEL_3X3.sharpen);
    const kB = convolveChannel3x3(curB, width, height, KERNEL_3X3.sharpen);
    const mix = Math.min(1.1, sharpness * 0.75);
    const inv = 1 - mix;
    for (let i = 0; i < count; i++) {
      curR[i] = clampVal(inv * curR[i] + mix * kR[i]);
      curG[i] = clampVal(inv * curG[i] + mix * kG[i]);
      curB[i] = clampVal(inv * curB[i] + mix * kB[i]);
    }
  }

  return {
    ...tensor,
    R: curR,
    G: curG,
    B: curB,
    enhanceMeta: {
      mode: 'tone_adjust',
      brightness,
      contrast,
      saturation,
      sharpness,
      denoise,
      autoLevels,
    },
  };
}

const COLOR_MATRIX_PRESETS = {
  golden_warm: {
    mat: [1.08, 0.04, -0.02, 0.01, 1.02, 0.0, -0.02, 0.01, 0.88],
    bias: [10, 4, -8],
    scaleFactor: 0.72,
  },
  cool_matte: {
    mat: [0.92, 0.02, 0.04, 0.0, 0.96, 0.04, 0.02, 0.04, 1.08],
    bias: [8, 10, 14],
    scaleFactor: 0.72,
  },
  sepia: {
    mat: [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131],
    bias: [0, 0, 0],
    scaleFactor: 0.82,
  },
};

function applyColorMatrixPreset(tensor, mode, strength) {
  const cfg = COLOR_MATRIX_PRESETS[mode];
  const { width, height, R, G, B } = tensor;
  const count = width * height;
  const blend = Math.max(0.15, Math.min(1.0, strength * cfg.scaleFactor));
  const inv = 1 - blend;
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = cfg.mat;
  const [b0, b1, b2] = cfg.bias;

  const outR = new Float32Array(count);
  const outG = new Float32Array(count);
  const outB = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = R[i];
    const g = G[i];
    const b = B[i];
    const tr = m0 * r + m1 * g + m2 * b + b0;
    const tg = m3 * r + m4 * g + m5 * b + b1;
    const tb = m6 * r + m7 * g + m8 * b + b2;
    outR[i] = clampVal(inv * r + blend * tr);
    outG[i] = clampVal(inv * g + blend * tg);
    outB[i] = clampVal(inv * b + blend * tb);
  }
  return {
    ...tensor,
    R: outR,
    G: outG,
    B: outB,
    enhanceMeta: { mode, strength },
  };
}

function applyLuminanceSplitOrCurve(tensor, mode, strength) {
  const { width, height, R, G, B } = tensor;
  const count = width * height;
  const blend = Math.max(0.2, Math.min(1.0, strength * 0.78));
  const inv = 1 - blend;
  const outR = new Float32Array(count);
  const outG = new Float32Array(count);
  const outB = new Float32Array(count);

  if (mode === 'cinematic') {
    const cFactor = (259 * (18 + 255)) / (255 * (259 - 18));
    for (let i = 0; i < count; i++) {
      let r = cFactor * (R[i] - 128) + 128;
      let g = cFactor * (G[i] - 128) + 128;
      let b = cFactor * (B[i] - 128) + 128;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const t = Math.max(0, Math.min(1, lum / 255));
      if (t < 0.5) {
        const sh = 1 - 2 * t;
        r -= 14 * sh;
        g += 4 * sh;
        b += 20 * sh;
      } else {
        const hi = 2 * t - 1;
        r += 18 * hi;
        g += 6 * hi;
        b -= 15 * hi;
      }
      const l2 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = l2 + 1.12 * (r - l2);
      g = l2 + 1.12 * (g - l2);
      b = l2 + 1.12 * (b - l2);
      outR[i] = clampVal(inv * R[i] + blend * r);
      outG[i] = clampVal(inv * G[i] + blend * g);
      outB[i] = clampVal(inv * B[i] + blend * b);
    }
  } else if (mode === 'film_fade') {
    const blackLift = 22 * Math.min(1.4, strength);
    for (let i = 0; i < count; i++) {
      const lum = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
      const lift = lum < 140 ? blackLift * Math.pow(1 - lum / 140, 1.4) : 0;
      let r = R[i] + lift + 7;
      let g = G[i] + lift + 3;
      let b = B[i] + lift - 5;
      const l2 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = l2 + 0.88 * (r - l2);
      g = l2 + 0.88 * (g - l2);
      b = l2 + 0.88 * (b - l2);
      outR[i] = clampVal(inv * R[i] + blend * r);
      outG[i] = clampVal(inv * G[i] + blend * g);
      outB[i] = clampVal(inv * B[i] + blend * b);
    }
  } else {
    // Low-light shadow gamma lift (Y^gamma, gamma < 1 lifts darks naturally)
    const gamma = Math.max(0.48, 1 - 0.34 * Math.min(1.4, strength));
    for (let i = 0; i < count; i++) {
      const lum = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
      const targetLum = 255 * Math.pow(Math.max(0, Math.min(1, lum / 255)), gamma) + 8;
      if (lum < 4) {
        outR[i] = clampVal(R[i] + targetLum * 0.4);
        outG[i] = clampVal(G[i] + targetLum * 0.4);
        outB[i] = clampVal(B[i] + targetLum * 0.4);
      } else {
        const ratio = targetLum / lum;
        outR[i] = clampVal(inv * R[i] + blend * clampVal(R[i] * ratio));
        outG[i] = clampVal(inv * G[i] + blend * clampVal(G[i] * ratio));
        outB[i] = clampVal(inv * B[i] + blend * clampVal(B[i] * ratio));
      }
    }
  }

  return {
    ...tensor,
    R: outR,
    G: outG,
    B: outB,
    enhanceMeta: { mode, strength },
  };
}

/**
 * Applies the selected Enhancement filter or preset.
 */
export function applyEnhanceStage(tensor, options = {}) {
  const mode = String(options.mode || options.preset || 'sharpen').toLowerCase();
  const strength = Math.max(0.1, Math.min(2.2, Number(options.strength ?? 1.0)));
  const threshold = Math.max(0, Math.min(120, Number(options.threshold ?? 18)));
  const { width, height } = tensor;
  const count = width * height;

  if (mode === 'tone_adjust') {
    return applyToneAdjustments(tensor, options);
  }

  if (COLOR_MATRIX_PRESETS[mode]) {
    return applyColorMatrixPreset(tensor, mode, strength);
  }

  if (mode === 'cinematic' || mode === 'film_fade' || mode === 'low_light') {
    return applyLuminanceSplitOrCurve(tensor, mode, strength);
  }

  if (mode === 'auto_enhance') {
    const out = applyToneAdjustments(tensor, {
      brightness: 4,
      contrast: 14 * Math.min(1.4, strength),
      saturation: 1.12,
      sharpness: 0.35 * Math.min(1.4, strength),
      denoise: 0,
      autoLevels: true,
    });
    out.enhanceMeta = { mode: 'auto_enhance', strength };
    return out;
  }

  if (mode === 'airy_clean') {
    const out = applyToneAdjustments(tensor, {
      brightness: 14 * Math.min(1.4, strength),
      contrast: 6,
      saturation: 1.04,
      sharpness: 0.15,
      denoise: 0.25,
      autoLevels: false,
    });
    out.enhanceMeta = { mode: 'airy_clean', strength };
    return out;
  }

  if (mode === 'portrait_glow') {
    const out = applyToneAdjustments(tensor, {
      brightness: 7 * Math.min(1.4, strength),
      contrast: 8 * Math.min(1.4, strength),
      saturation: 1.08,
      sharpness: 0.15,
      denoise: 0.4 * Math.min(1.4, strength),
      autoLevels: false,
    });
    out.enhanceMeta = { mode: 'portrait_glow', strength };
    return out;
  }

  if (mode === 'vivid_hdr') {
    return applyToneAdjustments(tensor, {
      brightness: 4,
      contrast: 22 * Math.min(1.5, strength),
      saturation: 1.28,
      sharpness: 0.65 * Math.min(1.5, strength),
      denoise: 0.15,
      autoLevels: true,
    });
  }

  if (mode === 'soft_film') {
    return applyToneAdjustments(tensor, {
      brightness: 10,
      contrast: -6,
      saturation: 0.9,
      sharpness: 0,
      denoise: 0.55 * Math.min(1.5, strength),
      autoLevels: false,
    });
  }

  if (mode === 'bw_editorial') {
    const out = applyToneAdjustments(tensor, {
      brightness: 2,
      contrast: 26 * Math.min(1.5, strength),
      saturation: 0,
      sharpness: 0.45,
      autoLevels: true,
    });
    out.enhanceMeta = { mode: 'bw_editorial', strength };
    return out;
  }

  if (mode === 'emboss') {
    const gray = computeLuminancePlane(tensor);
    const relief = convolveChannel3x3(gray, width, height, KERNEL_3X3.emboss);
    const outR = new Float32Array(count);
    const outG = new Float32Array(count);
    const outB = new Float32Array(count);
    const gain = 0.85 * strength;
    for (let i = 0; i < count; i++) {
      const val = clampVal(128 + relief[i] * gain);
      outR[i] = val;
      outG[i] = val;
      outB[i] = clampVal(val + 6);
    }
    return {
      ...tensor,
      R: outR,
      G: outG,
      B: outB,
      enhanceMeta: { mode: 'emboss', strength },
    };
  }

  if (mode === 'sketch') {
    const Y = computeLuminancePlane(tensor);
    let blur = convolveChannel3x3(Y, width, height, KERNEL_3X3.gaussian);
    blur = convolveChannel3x3(blur, width, height, KERNEL_3X3.gaussian);
    blur = convolveChannel3x3(blur, width, height, KERNEL_3X3.gaussian);
    const outR = new Float32Array(count);
    const outG = new Float32Array(count);
    const outB = new Float32Array(count);
    const gammaBoost = Math.max(0.65, Math.min(1.8, strength));

    for (let i = 0; i < count; i++) {
      const denom = Math.max(8, 255 - (255 - blur[i]) * 0.92);
      const dodge = Math.min(255, (Y[i] * 255) / denom);
      const shaded = 255 * Math.pow(dodge / 255, 1.35 * gammaBoost);
      const tone = clampVal(shaded);
      outR[i] = tone;
      outG[i] = clampVal(tone * 0.992);
      outB[i] = clampVal(tone * 0.978);
    }
    return {
      ...tensor,
      R: outR,
      G: outG,
      B: outB,
      enhanceMeta: { mode: 'sketch', strength },
    };
  }

  if (mode === 'gaussian' || mode === 'denoise') {
    let R = convolveChannel3x3(tensor.R, width, height, KERNEL_3X3.gaussian);
    let G = convolveChannel3x3(tensor.G, width, height, KERNEL_3X3.gaussian);
    let B = convolveChannel3x3(tensor.B, width, height, KERNEL_3X3.gaussian);

    if (strength > 1.05) {
      R = convolveChannel3x3(R, width, height, KERNEL_3X3.gaussian);
      G = convolveChannel3x3(G, width, height, KERNEL_3X3.gaussian);
      B = convolveChannel3x3(B, width, height, KERNEL_3X3.gaussian);
    }

    return {
      ...tensor,
      R,
      G,
      B,
      enhanceMeta: { mode: 'denoise', strength },
    };
  }

  if (mode === 'contrast' || mode === 'contrast_normalize') {
    return normalizeHistogramContrast(tensor, {
      lowPercentile: 0.02,
      highPercentile: 0.98,
      gamma: 0.94,
    });
  }

  if (mode === 'sharpen' || mode === 'crisp') {
    const base =
      options.normalizeContrast !== false
        ? normalizeHistogramContrast(tensor, { lowPercentile: 0.01, highPercentile: 0.99, gamma: 0.97 })
        : tensor;

    const sR = convolveChannel3x3(base.R, width, height, KERNEL_3X3.sharpen);
    const sG = convolveChannel3x3(base.G, width, height, KERNEL_3X3.sharpen);
    const sB = convolveChannel3x3(base.B, width, height, KERNEL_3X3.sharpen);

    const alpha = Math.min(1.35, Math.max(0.25, strength * 0.72));
    const oneMinus = 1 - alpha;

    const outR = new Float32Array(count);
    const outG = new Float32Array(count);
    const outB = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      outR[i] = clampVal(oneMinus * base.R[i] + alpha * sR[i]);
      outG[i] = clampVal(oneMinus * base.G[i] + alpha * sG[i]);
      outB[i] = clampVal(oneMinus * base.B[i] + alpha * sB[i]);
    }

    return {
      ...base,
      R: outR,
      G: outG,
      B: outB,
      enhanceMeta: { mode: 'sharpen', strength },
    };
  }

  if (mode === 'scan_cleanup' || mode === 'document_clean') {
    // 1. Suppress minor sensor noise before ink/contrast boosting
    const smoothR = convolveChannel3x3(tensor.R, width, height, KERNEL_3X3.gaussian);
    const smoothG = convolveChannel3x3(tensor.G, width, height, KERNEL_3X3.gaussian);
    const smoothB = convolveChannel3x3(tensor.B, width, height, KERNEL_3X3.gaussian);

    // 2. Lift bright paper regions while darkening ink contrast via percentile stretch
    const stretched = normalizeHistogramContrast(
      { ...tensor, R: smoothR, G: smoothG, B: smoothB },
      { lowPercentile: 0.03, highPercentile: 0.93, gamma: 0.84 }
    );

    // 3. Apply crisp edge sharpening for text legibility
    const sharpR = convolveChannel3x3(stretched.R, width, height, KERNEL_3X3.sharpen);
    const sharpG = convolveChannel3x3(stretched.G, width, height, KERNEL_3X3.sharpen);
    const sharpB = convolveChannel3x3(stretched.B, width, height, KERNEL_3X3.sharpen);

    const mix = Math.min(1.0, Math.max(0.35, strength * 0.65));
    const outR = new Float32Array(count);
    const outG = new Float32Array(count);
    const outB = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      // Gentle paper brightening near highlights so scans appear crisp & legible
      const rawR = (1 - mix) * stretched.R[i] + mix * sharpR[i];
      const rawG = (1 - mix) * stretched.G[i] + mix * sharpG[i];
      const rawB = (1 - mix) * stretched.B[i] + mix * sharpB[i];
      const lum = 0.2126 * rawR + 0.7152 * rawG + 0.0722 * rawB;
      const whiteLift = lum > 175 ? ((lum - 175) / 80) * 18 : 0;

      outR[i] = clampVal(rawR + whiteLift);
      outG[i] = clampVal(rawG + whiteLift);
      outB[i] = clampVal(rawB + whiteLift);
    }

    return {
      ...stretched,
      R: outR,
      G: outG,
      B: outB,
      enhanceMeta: { mode: 'scan_cleanup', strength },
    };
  }

  if (mode === 'laplacian' || mode === 'glow_outlines') {
    const smoothY = convolveChannel3x3(
      computeLuminancePlane(tensor),
      width,
      height,
      KERNEL_3X3.gaussian
    );
    const lap = convolveChannel3x3(smoothY, width, height, KERNEL_3X3.laplacian8);

    const outR = new Float32Array(count);
    const outG = new Float32Array(count);
    const outB = new Float32Array(count);
    const gain = 1.45 * strength;

    for (let i = 0; i < count; i++) {
      const mag = Math.max(0, Math.abs(lap[i]) - threshold * 0.5) * gain;
      const val = clampVal(mag);
      // Warm lavender/violet tinted edge luminance on deep charcoal canvas
      outR[i] = clampVal(18 + val * 0.92);
      outG[i] = clampVal(22 + val * 0.9);
      outB[i] = clampVal(36 + val * 1.0);
    }

    return {
      ...tensor,
      R: outR,
      G: outG,
      B: outB,
      enhanceMeta: { mode: 'laplacian', strength },
    };
  }

  // Default / Architectural Line-Art & Sobel Edge Extraction
  const isInkPaper = mode === 'line_art' || mode === 'blueprint_ink' || options.invertEdges === true;
  const smoothY = convolveChannel3x3(
    computeLuminancePlane(tensor),
    width,
    height,
    KERNEL_3X3.gaussian
  );
  const gx = convolveChannel3x3(smoothY, width, height, KERNEL_3X3.sobelX);
  const gy = convolveChannel3x3(smoothY, width, height, KERNEL_3X3.sobelY);

  const outR = new Float32Array(count);
  const outG = new Float32Array(count);
  const outB = new Float32Array(count);
  const gain = (isInkPaper ? 1.08 : 1.0) * strength;

  for (let i = 0; i < count; i++) {
    const mag = Math.hypot(gx[i], gy[i]);
    const cleanMag = mag <= threshold ? 0 : clampVal((mag - threshold) * gain);

    if (isInkPaper) {
      // Crisp dark drafting ink on luminous warm cream archival paper
      const t = cleanMag / 255;
      outR[i] = clampVal(252 - t * 232);
      outG[i] = clampVal(250 - t * 224);
      outB[i] = clampVal(245 - t * 204);
    } else {
      // Studio edge sketch: crisp silver-violet edge relief
      outR[i] = clampVal(15 + cleanMag * 0.94);
      outG[i] = clampVal(19 + cleanMag * 0.93);
      outB[i] = clampVal(34 + cleanMag);
    }
  }

  return {
    ...tensor,
    R: outR,
    G: outG,
    B: outB,
    enhanceMeta: {
      mode: isInkPaper ? 'line_art' : 'sobel',
      strength,
      threshold,
    },
  };
}
