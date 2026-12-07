/**
 * Browser-side Float32Array + HTML5 Canvas Image Processing Engine
 * Automatically handles requests when running on static hosting (e.g. GitHub Pages)
 * without a local Node.js backend server.
 */

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function formatBytesLabel(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function rgbToHex(r, g, b) {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((n) => n.toString(16).padStart(2, '0').toUpperCase())
      .join('')
  );
}

async function decodeBlobToTensor(blob, opts = {}) {
  const bitmap = await createImageBitmap(blob);
  const originalWidth = bitmap.width;
  const originalHeight = bitmap.height;
  const originalBytes = blob.size || originalWidth * originalHeight * 2;

  let w = originalWidth;
  let h = originalHeight;
  const maxDim = opts.maxDim || 1440;

  if (opts.targetWidth && opts.targetHeight && opts.exactDimensions) {
    w = Math.max(32, Math.min(2000, Math.round(opts.targetWidth)));
    h = Math.max(32, Math.min(2000, Math.round(opts.targetHeight)));
  } else if (opts.targetWidth) {
    w = Math.min(originalWidth, Math.max(32, Math.round(opts.targetWidth)));
    h = Math.max(32, Math.round((w / Math.max(1, originalWidth)) * originalHeight));
  } else if (opts.resolutionScale && opts.resolutionScale > 0 && opts.resolutionScale <= 1) {
    const capRatio = Math.min(1, 1400 / Math.max(originalWidth, originalHeight));
    const eff = opts.resolutionScale * capRatio;
    w = Math.max(32, Math.round(originalWidth * eff));
    h = Math.max(32, Math.round(originalHeight * eff));
  } else if (Math.max(w, h) > maxDim) {
    const ratio = maxDim / Math.max(w, h);
    w = Math.round(w * ratio);
    h = Math.round(h * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  const imgData = ctx.getImageData(0, 0, w, h);
  const count = w * h;
  const R = new Float32Array(count);
  const G = new Float32Array(count);
  const B = new Float32Array(count);
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    R[i] = imgData.data[p];
    G[i] = imgData.data[p + 1];
    B[i] = imgData.data[p + 2];
  }

  const format = (blob.type?.split('/')[1] || 'jpeg').toLowerCase();
  return {
    R,
    G,
    B,
    width: w,
    height: h,
    originalWidth,
    originalHeight,
    originalBytes,
    originalSizeLabel: formatBytesLabel(originalBytes),
    format,
  };
}

async function encodeTensor(tensor, { format = 'png', quality = 86 } = {}) {
  const { width, height, R, G, B } = tensor;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(width, height);
  const count = width * height;
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    imgData.data[p] = clampByte(R[i]);
    imgData.data[p + 1] = clampByte(G[i]);
    imgData.data[p + 2] = clampByte(B[i]);
    imgData.data[p + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const mime =
    format === 'webp' ? 'image/webp' : format === 'jpeg' || format === 'jpg' ? 'image/jpeg' : 'image/png';
  const q = Math.max(0.2, Math.min(0.98, quality / 100));

  const outBlob = await new Promise((resolve) => canvas.toBlob(resolve, mime, q));
  const dataUrl = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.readAsDataURL(outBlob);
  });

  const outBytes = outBlob?.size || Math.round(dataUrl.length * 0.75);
  return {
    dataUrl,
    bytes: outBytes,
    sizeLabel: formatBytesLabel(outBytes),
    format: mime.split('/')[1],
  };
}

function convolve3x3(src, w, h, k) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y + 1 < h ? y + 1 : h - 1;
    const r0 = ym1 * w, r1 = y * w, r2 = yp1 * w;
    for (let x = 0; x < w; x++) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x + 1 < w ? x + 1 : w - 1;
      out[r1 + x] =
        k[0] * src[r0 + xm1] + k[1] * src[r0 + x] + k[2] * src[r0 + xp1] +
        k[3] * src[r1 + xm1] + k[4] * src[r1 + x] + k[5] * src[r1 + xp1] +
        k[6] * src[r2 + xm1] + k[7] * src[r2 + x] + k[8] * src[r2 + xp1];
    }
  }
  return out;
}

function analyzeBrowserTensor(tensor) {
  const { width, height, R, G, B } = tensor;
  const count = width * height;
  const Y = new Float32Array(count);
  const binsY = new Uint32Array(32);
  const binsR = new Uint32Array(32);
  const binsG = new Uint32Array(32);
  const binsB = new Uint32Array(32);
  let sumY = 0, sumY2 = 0;

  for (let i = 0; i < count; i++) {
    const y = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
    Y[i] = y;
    sumY += y;
    sumY2 += y * y;
    binsY[clampByte(y) >> 3]++;
    binsR[clampByte(R[i]) >> 3]++;
    binsG[clampByte(G[i]) >> 3]++;
    binsB[clampByte(B[i]) >> 3]++;
  }

  const meanY = sumY / count;
  const stdY = Math.sqrt(Math.max(0, sumY2 / count - meanY * meanY));
  const contrastScore = Math.min(100, Math.round((stdY / 68) * 100));

  const gx = convolve3x3(Y, width, height, [-1, 0, 1, -2, 0, 2, -1, 0, 1]);
  const gy = convolve3x3(Y, width, height, [-1, -2, -1, 0, 0, 0, 1, 2, 1]);
  let edges = 0;
  for (let i = 0; i < count; i++) if (Math.hypot(gx[i], gy[i]) >= 42) edges++;
  const edgeDensityPct = Number(((edges / count) * 100).toFixed(1));

  const norm = (arr) => {
    let pk = 1;
    for (let i = 0; i < 32; i++) if (arr[i] > pk) pk = arr[i];
    return Array.from(arr, (v) => Number((v / pk).toFixed(3)));
  };

  const step = Math.max(1, Math.floor(count / 900));
  const pointCloud = [];
  const spatialSamples = [];
  for (let i = 0; i < count; i += step) {
    const px = i % width, py = (i - px) / width;
    pointCloud.push({ rgb: [Math.round(R[i]), Math.round(G[i]), Math.round(B[i])], hex: rgbToHex(R[i], G[i], B[i]) });
    spatialSamples.push([px / Math.max(1, width - 1) - 0.5, -(py / Math.max(1, height - 1) - 0.5), Y[i] / 255]);
    if (pointCloud.length >= 900) break;
  }

  // Deterministic 5-bucket color swatches
  const buckets = Array.from({ length: 5 }, (_, k) => pointCloud[Math.min(pointCloud.length - 1, Math.floor(((k + 0.5) / 5) * pointCloud.length))]);
  const dominantPalette = buckets.map((b) => ({
    hex: b?.hex || '#CBD5E1',
    rgb: b?.rgb || [203, 213, 225],
    sharePct: 20,
  }));

  return {
    dimensions: {
      width,
      height,
      originalWidth: tensor.originalWidth,
      originalHeight: tensor.originalHeight,
      channels: 3,
      format: tensor.format,
    },
    fileSize: {
      originalBytes: tensor.originalBytes,
      originalSizeLabel: tensor.originalSizeLabel,
    },
    contrastScore,
    contrastLabel: contrastScore >= 68 ? 'High Contrast' : contrastScore >= 40 ? 'Balanced' : 'Soft Tone',
    edgeDensityPct,
    histograms: { r: norm(binsR), g: norm(binsG), b: norm(binsB), luma: norm(binsY) },
    dominantPalette,
    dominantPaletteHex: dominantPalette.map((d) => d.hex),
    pointCloud,
    spatialSamples,
    meanVector: [128, 128, 128],
    eigenvectors: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    aspect: Number((width / Math.max(1, height)).toFixed(3)),
  };
}

function applyBrowserEnhance(tensor, params = {}) {
  const mode = String(params.mode || 'sharpen').toLowerCase();
  const { width, height, R, G, B } = tensor;
  const count = width * height;
  const strength = Number(params.strength ?? 1.0);

  if (mode === 'line_art' || mode === 'sobel') {
    const Y = new Float32Array(count);
    for (let i = 0; i < count; i++) Y[i] = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
    const gx = convolve3x3(Y, width, height, [-1, 0, 1, -2, 0, 2, -1, 0, 1]);
    const gy = convolve3x3(Y, width, height, [-1, -2, -1, 0, 0, 0, 1, 2, 1]);
    const outR = new Float32Array(count), outG = new Float32Array(count), outB = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const m = Math.min(255, Math.max(0, (Math.hypot(gx[i], gy[i]) - 14) * strength));
      if (mode === 'line_art') {
        const t = m / 255;
        outR[i] = 252 - t * 232; outG[i] = 250 - t * 224; outB[i] = 245 - t * 204;
      } else {
        outR[i] = 15 + m * 0.94; outG[i] = 19 + m * 0.93; outB[i] = 34 + m;
      }
    }
    return { ...tensor, R: outR, G: outG, B: outB };
  }

  if (mode === 'laplacian') {
    const Y = new Float32Array(count);
    for (let i = 0; i < count; i++) Y[i] = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
    const lap = convolve3x3(Y, width, height, [-1, -1, -1, -1, 8, -1, -1, -1, -1]);
    const outR = new Float32Array(count), outG = new Float32Array(count), outB = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const v = Math.min(255, Math.abs(lap[i]) * 1.4 * strength);
      outR[i] = 18 + v * 0.92; outG[i] = 22 + v * 0.9; outB[i] = 36 + v;
    }
    return { ...tensor, R: outR, G: outG, B: outB };
  }

  if (mode === 'emboss') {
    const Y = new Float32Array(count);
    for (let i = 0; i < count; i++) Y[i] = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
    const emb = convolve3x3(Y, width, height, [-2, -1, 0, -1, 1, 1, 0, 1, 2]);
    const outR = new Float32Array(count), outG = new Float32Array(count), outB = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const v = clampByte(128 + emb[i] * 0.85 * strength);
      outR[i] = v; outG[i] = v; outB[i] = clampByte(v + 6);
    }
    return { ...tensor, R: outR, G: outG, B: outB };
  }

  if (mode === 'sketch') {
    const Y = new Float32Array(count);
    for (let i = 0; i < count; i++) Y[i] = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
    const blur = convolve3x3(Y, width, height, [1/16,2/16,1/16,2/16,4/16,2/16,1/16,2/16,1/16]);
    const outR = new Float32Array(count), outG = new Float32Array(count), outB = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const v = clampByte(255 * Math.pow(Math.min(1, (Y[i] * 255 / Math.max(8, 255 - (255 - blur[i]) * 0.9)) / 255), 1.35 * strength));
      outR[i] = v; outG[i] = v * 0.99; outB[i] = v * 0.97;
    }
    return { ...tensor, R: outR, G: outG, B: outB };
  }

  const br = mode === 'vivid_hdr' ? 6 : mode === 'scan_cleanup' ? 16 : mode === 'soft_film' ? 10 : Number(params.brightness ?? 0);
  const ct = mode === 'vivid_hdr' || mode === 'bw_editorial' ? 24 : mode === 'scan_cleanup' ? 32 : Number(params.contrast ?? 0);
  const sat = mode === 'bw_editorial' ? 0 : mode === 'vivid_hdr' ? 1.28 : Number(params.saturation ?? 1.0);
  const cFactor = (259 * (ct + 255)) / (255 * (259 - Math.min(250, ct)));

  let outR = new Float32Array(count), outG = new Float32Array(count), outB = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let r = cFactor * (R[i] + br - 128) + 128;
    let g = cFactor * (G[i] + br - 128) + 128;
    let b = cFactor * (B[i] + br - 128) + 128;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    outR[i] = clampByte(l + sat * (r - l));
    outG[i] = clampByte(l + sat * (g - l));
    outB[i] = clampByte(l + sat * (b - l));
  }

  if (mode === 'gaussian' || mode === 'soft_film') {
    const k = [1/16,2/16,1/16,2/16,4/16,2/16,1/16,2/16,1/16];
    outR = convolve3x3(outR, width, height, k);
    outG = convolve3x3(outG, width, height, k);
    outB = convolve3x3(outB, width, height, k);
  } else if (mode === 'sharpen' || mode === 'scan_cleanup' || Number(params.sharpness ?? 0) > 0.2) {
    const k = [0, -0.4, 0, -0.4, 2.6, -0.4, 0, -0.4, 0];
    outR = convolve3x3(outR, width, height, k);
    outG = convolve3x3(outG, width, height, k);
    outB = convolve3x3(outB, width, height, k);
  }
  return { ...tensor, R: outR, G: outG, B: outB };
}

function applyBrowserTransform(tensor, params = {}) {
  const { width, height, R, G, B } = tensor;
  const count = width * height;
  const outR = new Float32Array(count), outG = new Float32Array(count), outB = new Float32Array(count);
  const rad = ((Number(params.angleDeg ?? 0)) * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const s = Math.max(0.25, Number(params.scale ?? 1));
  const flip = params.flipX ? -1 : 1;
  const sh = Number(params.shearX ?? 0);
  const cx = width * 0.5, cy = height * 0.5;

  for (let y = 0; y < height; y++) {
    const dy = (y - cy) / s;
    for (let x = 0; x < width; x++) {
      const dx = ((x - cx) * flip) / s - sh * dy;
      const sx = Math.round(cx + dx * cos + dy * sin);
      const sy = Math.round(cy - dx * sin + dy * cos);
      const idx = y * width + x;
      if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
        const si = sy * width + sx;
        outR[idx] = R[si]; outG[idx] = G[si]; outB[idx] = B[si];
      } else {
        outR[idx] = 248; outG[idx] = 247; outB[idx] = 243;
      }
    }
  }
  return { ...tensor, R: outR, G: outG, B: outB };
}

function applyBrowserMood(tensor, presetName = 'golden-hour', intensity = 0.85) {
  const palettes = {
    'warm-analog': [18, 4, -18],
    'nordic-matte': [-10, 4, 16],
    'golden-hour': [28, 12, -26],
    'crisp-editorial': [6, 6, 12],
  };
  const [dr, dg, db] = palettes[presetName] || palettes['warm-analog'];
  const count = tensor.width * tensor.height;
  const outR = new Float32Array(count), outG = new Float32Array(count), outB = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    outR[i] = clampByte(tensor.R[i] + dr * intensity);
    outG[i] = clampByte(tensor.G[i] + dg * intensity);
    outB[i] = clampByte(tensor.B[i] + db * intensity);
  }
  return { ...tensor, R: outR, G: outG, B: outB };
}

export async function runClientFallback(endpoint, blob, params = {}) {
  const tensor = await decodeBlobToTensor(blob, params);

  if (endpoint === '/inspect') {
    return { stagesExecuted: ['Read', 'Analyze'], ...analyzeBrowserTensor(tensor) };
  }

  let working = tensor;
  const stagesExecuted = ['Read'];

  if (endpoint === '/transform') {
    working = applyBrowserTransform(working, params);
    stagesExecuted.push('Transform');
  } else if (endpoint === '/enhance') {
    working = applyBrowserEnhance(working, params);
    stagesExecuted.push('Enhance');
  } else if (endpoint === '/color-transfer') {
    working = applyBrowserMood(working, params.presetName, Number(params.intensity ?? 0.85));
    stagesExecuted.push('Enhance');
  } else if (endpoint === '/compress') {
    if (working.width !== working.originalWidth) stagesExecuted.push('Transform');
    stagesExecuted.push('Compress');
  } else if (endpoint === '/pipeline') {
    if (params.applyTransform || (params.angleDeg && Number(params.angleDeg) !== 0)) {
      working = applyBrowserTransform(working, params);
      stagesExecuted.push('Transform');
    }
    if (params.applyEnhance !== false) {
      working = applyBrowserEnhance(working, { mode: params.enhanceMode || 'scan_cleanup' });
      stagesExecuted.push('Enhance');
    }
    if (params.moodPreset) {
      working = applyBrowserMood(working, params.moodPreset, Number(params.intensity ?? 0.8));
    }
    if (params.applyCompress) stagesExecuted.push('Compress');
  }

  const defaultFmt =
    working.format === 'jpeg' || working.format === 'jpg'
      ? 'jpeg'
      : working.format === 'webp'
      ? 'webp'
      : 'png';
  const enc = await encodeTensor(working, {
    format: params.format || defaultFmt,
    quality: Number(params.quality ?? 88),
  });
  const insights = analyzeBrowserTensor(working);
  stagesExecuted.push('Analyze');

  const origB = working.originalBytes;
  const savedBytes = origB - enc.bytes;
  const savedPercent = Number((((origB - enc.bytes) / Math.max(1, origB)) * 100).toFixed(1));

  return {
    stagesExecuted,
    imageBase64: enc.dataUrl,
    format: enc.format,
    dimensions: insights.dimensions,
    fileSize: {
      originalBytes: origB,
      originalSizeLabel: formatBytesLabel(origB),
      compressedBytes: enc.bytes,
      compressedSizeLabel: enc.sizeLabel,
      outputBytes: enc.bytes,
      outputSizeLabel: enc.sizeLabel,
      savedBytes,
      savedPercent,
    },
    insights,
  };
}
