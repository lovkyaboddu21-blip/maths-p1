/**
 * MatrixVision Unified 5-Stage Express Router (routes/process.js)
 * Exposes:
 *   GET  /api/health
 *   POST /api/inspect    (Read + Analyze)
 *   POST /api/transform  (Read + Transform + Analyze)
 *   POST /api/enhance    (Read + Enhance + Analyze)
 *   POST /api/compress   (Read + Compress + Analyze)
 *   POST /api/pipeline   (Read -> Transform -> Enhance -> Compress -> Analyze)
 */

import { Router } from 'express';
import multer from 'multer';
import { readImageBuffer, encodeTensorToOutput, formatBytesLabel } from '../math_engine/reader.js';
import { applyAffineTransform, applyPerspectiveDeskew } from '../math_engine/transform.js';
import { applyEnhanceStage } from '../math_engine/enhance.js';
import { applyCompressStage } from '../math_engine/compress.js';
import { applyInpaintStage } from '../math_engine/inpaint.js';
import { analyzeImageTensor } from '../math_engine/analyze.js';
import { applyColorMoodTransfer } from '../math_engine/colorTransfer.js';

const router = Router();

const ALLOWED_MIME_PREFIXES = ['image/'];
const ALLOWED_EXT_RE = /\.(png|jpe?g|webp|tiff?|gif|avif|bmp)$/i;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
  },
  fileFilter(_req, file, cb) {
    const mimeOk =
      file.mimetype && ALLOWED_MIME_PREFIXES.some((prefix) => file.mimetype.startsWith(prefix));
    const extOk = file.originalname && ALLOWED_EXT_RE.test(file.originalname);

    if (mimeOk || extOk) {
      return cb(null, true);
    }

    const err = new Error(
      `Unsupported file "${file.originalname || 'upload'}". Please upload a PNG, JPEG, WebP, or TIFF image.`
    );
    err.statusCode = 400;
    return cb(err);
  },
});

function parseJson(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Malformed JSON parameter in request body.');
    err.statusCode = 400;
    throw err;
  }
}

function parseBool(raw, fallback = false) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  return raw === true || raw === 'true' || raw === '1';
}

function buildFileSizeMetrics(originalBytes, outputBytes) {
  const safeOrig = Math.max(1, originalBytes || outputBytes || 1);
  const safeOut = Math.max(1, outputBytes || safeOrig);
  const savedBytes = safeOrig - safeOut;
  const savedPercent = Number((((safeOrig - safeOut) / safeOrig) * 100).toFixed(1));
  return {
    originalBytes: safeOrig,
    originalSizeLabel: formatBytesLabel(safeOrig),
    compressedBytes: safeOut,
    compressedSizeLabel: formatBytesLabel(safeOut),
    outputBytes: safeOut,
    outputSizeLabel: formatBytesLabel(safeOut),
    savedBytes,
    savedPercent,
  };
}

router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    engine: 'MatrixVision 5-Stage Linear Algebra Engine',
    stages: ['Read', 'Transform', 'Enhance', 'Compress', 'Analyze'],
  });
});

/**
 * POST /api/inspect
 * Stage 1 (Read) + Stage 5 (Analyze)
 */
router.post('/inspect', upload.single('image'), async (req, res, next) => {
  try {
    const t0 = performance.now();
    const tensor = await readImageBuffer(req.file?.buffer, { maxDim: 1440 });
    const insights = analyzeImageTensor(tensor);

    res.json({
      stagesExecuted: ['Read', 'Analyze'],
      timingMs: Number((performance.now() - t0).toFixed(1)),
      ...insights,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/transform
 * Stage 1 (Read) + Stage 2 (Transform: Affine or 4-Point Homography Deskew) + Stage 5 (Analyze)
 */
router.post('/transform', upload.single('image'), async (req, res, next) => {
  try {
    const t0 = performance.now();
    const tensor = await readImageBuffer(req.file?.buffer, { maxDim: 1440 });

    const srcCorners = parseJson(req.body.srcCorners ?? req.body.srcPts, null);
    const matrix = parseJson(req.body.matrix, null);
    const angleDeg = Number(req.body.angleDeg ?? 0);
    const scale = Number(req.body.scale ?? 1);
    const shearX = Number(req.body.shearX ?? 0);
    const shearY = Number(req.body.shearY ?? 0);
    const flipX = parseBool(req.body.flipX, false);
    const flipY = parseBool(req.body.flipY, false);

    let transformed;
    if (Array.isArray(srcCorners) && srcCorners.length === 4) {
      transformed = applyPerspectiveDeskew(tensor, srcCorners, {
        keepInputDimensions: parseBool(req.body.keepInputDimensions, false),
      });
    } else {
      transformed = applyAffineTransform(tensor, {
        matrix,
        angleDeg,
        scale,
        shearX,
        shearY,
        flipX,
        flipY,
      });
    }

    const nativeOutFmt =
      tensor.format === 'jpeg' || tensor.format === 'jpg'
        ? 'jpeg'
        : tensor.format === 'webp'
        ? 'webp'
        : 'png';
    const encoded = await encodeTensorToOutput(transformed, {
      format: req.body.format || nativeOutFmt,
      quality: Number(req.body.quality ?? 90),
    });
    const insights = analyzeImageTensor(transformed);

    res.json({
      stagesExecuted: ['Read', 'Transform', 'Analyze'],
      imageBase64: encoded.dataUrl,
      format: encoded.format,
      dimensions: insights.dimensions,
      fileSize: buildFileSizeMetrics(tensor.originalBytes, encoded.bytes),
      transformMeta: transformed.transformMeta,
      insights,
      timingMs: Number((performance.now() - t0).toFixed(1)),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/enhance
 * Stage 1 (Read) + Stage 3 (Enhance: Convolution Kernels + Contrast Normalization) + Stage 5 (Analyze)
 */
router.post('/enhance', upload.single('image'), async (req, res, next) => {
  try {
    const t0 = performance.now();
    const tensor = await readImageBuffer(req.file?.buffer, { maxDim: 1440 });

    const mode = req.body.mode || req.body.preset || 'sharpen';
    const strength = Number(req.body.strength ?? 1.0);
    const threshold = Number(req.body.threshold ?? 18);
    const invertEdges = parseBool(req.body.invertEdges, false);
    const normalizeContrast = req.body.normalizeContrast !== 'false' && req.body.normalizeContrast !== false;

    const enhanced = applyEnhanceStage(tensor, {
      mode,
      strength,
      threshold,
      invertEdges,
      normalizeContrast,
      brightness: req.body.brightness,
      contrast: req.body.contrast,
      saturation: req.body.saturation,
      sharpness: req.body.sharpness,
      denoise: req.body.denoise,
      autoLevels: req.body.autoLevels,
    });

    const nativeOutFmt =
      tensor.format === 'jpeg' || tensor.format === 'jpg'
        ? 'jpeg'
        : tensor.format === 'webp'
        ? 'webp'
        : 'png';
    const encoded = await encodeTensorToOutput(enhanced, {
      format: req.body.format || nativeOutFmt,
      quality: Number(req.body.quality ?? 90),
    });
    const insights = analyzeImageTensor(enhanced);

    res.json({
      stagesExecuted: ['Read', 'Enhance', 'Analyze'],
      imageBase64: encoded.dataUrl,
      format: encoded.format,
      dimensions: insights.dimensions,
      fileSize: buildFileSizeMetrics(tensor.originalBytes, encoded.bytes),
      enhanceMeta: enhanced.enhanceMeta,
      insights,
      timingMs: Number((performance.now() - t0).toFixed(1)),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/compress
 * Stage 1 (Read) + Stage 4 (Compress: Rank-k SVD + 8x8 DCT + WebP/JPEG encoding) + Stage 5 (Analyze)
 */
router.post('/compress', upload.single('image'), async (req, res, next) => {
  try {
    const t0 = performance.now();
    const resolutionScale = req.body.resolutionScale ? Number(req.body.resolutionScale) : undefined;
    const targetWidth = req.body.targetWidth ? Number(req.body.targetWidth) : undefined;
    const targetHeight = req.body.targetHeight ? Number(req.body.targetHeight) : undefined;
    const exactDimensions = parseBool(req.body.exactDimensions, false);
    const maxDim = Number(
      req.body.maxDim ?? (resolutionScale || targetWidth || targetHeight ? 3840 : 1440)
    );
    const tensor = await readImageBuffer(req.file?.buffer, {
      maxDim,
      scale: resolutionScale,
      targetWidth,
      targetHeight,
      exactDimensions,
    });

    const isEnlarging =
      tensor.width > tensor.originalWidth || tensor.height > tensor.originalHeight;
    const rank = Number(req.body.rank ?? 24);
    const quality = Number(req.body.quality ?? 74);
    const format = req.body.format || 'webp';
    const dctRetention = isEnlarging ? 1.0 : Number(req.body.dctRetention ?? 0.8);
    const skipSvd =
      parseBool(req.body.skipSvd, false) ||
      isEnlarging ||
      format === 'png' ||
      tensor.width * tensor.height > 2200000;

    const { tensor: compressedTensor, encoded, metrics } = await applyCompressStage(tensor, {
      rank,
      dctRetention,
      format,
      quality,
      skipSvd,
    });

    const insights = analyzeImageTensor(compressedTensor);
    const didResize =
      tensor.width !== tensor.originalWidth || tensor.height !== tensor.originalHeight;
    const stagesExecuted = didResize
      ? ['Read', 'Transform', 'Compress', 'Analyze']
      : ['Read', 'Compress', 'Analyze'];

    res.json({
      stagesExecuted,
      imageBase64: encoded.dataUrl,
      format: encoded.format,
      dimensions: insights.dimensions,
      fileSize: buildFileSizeMetrics(tensor.originalBytes, encoded.bytes),
      compression: metrics,
      insights,
      timingMs: Number((performance.now() - t0).toFixed(1)),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/inpaint
 * Stage 1 (Read) + Matrix Laplace/Texture Inpainting (Brush Mask or Auto Overlay Removal) + Stage 5 (Analyze)
 */
router.post('/inpaint', upload.single('image'), async (req, res, next) => {
  try {
    const t0 = performance.now();
    const tensor = await readImageBuffer(req.file?.buffer, { maxDim: 1440 });

    const mode = req.body.mode || 'brush';
    const strokes = parseJson(req.body.strokes, []);
    const sensitivity = Number(req.body.sensitivity ?? 1.0);

    const inpainted = applyInpaintStage(tensor, {
      mode,
      strokes,
      sensitivity,
    });

    const nativeOutFmt =
      tensor.format === 'jpeg' || tensor.format === 'jpg'
        ? 'jpeg'
        : tensor.format === 'webp'
        ? 'webp'
        : 'png';
    const encoded = await encodeTensorToOutput(inpainted, {
      format: req.body.format || nativeOutFmt,
      quality: Number(req.body.quality ?? 90),
    });
    const insights = analyzeImageTensor(inpainted);

    res.json({
      stagesExecuted: ['Read', 'Enhance', 'Analyze'],
      imageBase64: encoded.dataUrl,
      format: encoded.format,
      dimensions: insights.dimensions,
      fileSize: buildFileSizeMetrics(tensor.originalBytes, encoded.bytes),
      inpaintMeta: inpainted.inpaintMeta,
      insights,
      timingMs: Number((performance.now() - t0).toFixed(1)),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/color-transfer
 * Stage 1 (Read) + 3x3 Covariance Color Mood Transfer + Stage 5 (Analyze)
 */
router.post(
  '/color-transfer',
  upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'referenceImage', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const t0 = performance.now();
      const srcFile = req.files?.image?.[0];
      const tensor = await readImageBuffer(srcFile?.buffer, { maxDim: 840 });

      const refFile = req.files?.referenceImage?.[0];
      const referenceMatrices = refFile?.buffer
        ? await readImageBuffer(refFile.buffer, { maxDim: 360 })
        : null;

      const presetName = req.body.presetName || req.body.moodPreset || 'warm-analog';
      const intensity = Number(req.body.intensity ?? 0.85);

      const transferred = applyColorMoodTransfer(tensor, {
        referenceMatrices,
        presetName,
        intensity,
      });

      const encoded = await encodeTensorToOutput(
        { ...tensor, R: transferred.R, G: transferred.G, B: transferred.B },
        { format: req.body.format || 'png', quality: Number(req.body.quality ?? 90) }
      );
      const insights = analyzeImageTensor({
        ...tensor,
        R: transferred.R,
        G: transferred.G,
        B: transferred.B,
      });

      res.json({
        stagesExecuted: ['Read', 'Enhance', 'Analyze'],
        imageBase64: encoded.dataUrl,
        format: encoded.format,
        dimensions: insights.dimensions,
        fileSize: buildFileSizeMetrics(tensor.originalBytes, encoded.bytes),
        insights,
        timingMs: Number((performance.now() - t0).toFixed(1)),
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/pipeline
 * Chains Read -> [Transform] -> [Enhance] -> [Mood] -> [Compress] -> Analyze in a single in-memory pass.
 */
router.post(
  '/pipeline',
  upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'referenceImage', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const totalStart = performance.now();
      const stageTimingsMs = {};
      const stagesExecuted = ['Read'];

      const srcFile = req.files?.image?.[0] || req.file;
      const tRead = performance.now();
      let working = await readImageBuffer(srcFile?.buffer, {
        maxDim: Number(req.body.maxDim ?? 1440),
        targetWidth: req.body.targetWidth ? Number(req.body.targetWidth) : undefined,
        targetHeight: req.body.targetHeight ? Number(req.body.targetHeight) : undefined,
        exactDimensions: parseBool(req.body.exactDimensions, false),
      });
      stageTimingsMs.Read = Number((performance.now() - tRead).toFixed(1));

      const workflow = String(req.body.workflow || req.body.preset || '').toLowerCase();
      const stepsInput = parseJson(req.body.steps, null);

      let doDeskew = parseBool(req.body.applyTransform, false);
      let doEnhance = parseBool(req.body.applyEnhance, false);
      let doMood = parseBool(req.body.applyMood, false);
      let doCompress = parseBool(req.body.applyCompress, false);

      let enhanceMode = req.body.enhanceMode || req.body.mode || 'scan_cleanup';
      let enhanceStrength = Number(req.body.strength ?? 1.0);
      let enhanceThreshold = Number(req.body.threshold ?? 18);
      let invertEdges = parseBool(req.body.invertEdges, false);

      let srcCorners = parseJson(req.body.srcCorners ?? req.body.srcPts, null);
      let matrix = parseJson(req.body.matrix, null);
      let angleDeg = Number(req.body.angleDeg ?? 0);
      let scale = Number(req.body.scale ?? 1);
      let shearX = Number(req.body.shearX ?? 0);
      let flipX = parseBool(req.body.flipX, false);

      let moodPreset = req.body.moodPreset || req.body.presetName || 'warm-analog';
      let moodIntensity = Number(req.body.intensity ?? 0.85);

      let compRank = Number(req.body.rank ?? 24);
      let compQuality = Number(req.body.quality ?? 78);
      let compFormat = req.body.format || 'webp';
      let compDct = Number(req.body.dctRetention ?? 0.8);
      let skipSvd = parseBool(req.body.skipSvd, false);

      if (workflow === 'smart_document_restore') {
        doDeskew = req.body.applyTransform !== 'false';
        doEnhance = req.body.applyEnhance !== 'false';
        doCompress = parseBool(req.body.applyCompress, false);
        enhanceMode = req.body.enhanceMode || 'scan_cleanup';
        compFormat = req.body.format || 'webp';
      } else if (workflow === 'web_media_optimize') {
        doCompress = true;
        compFormat = req.body.format || 'webp';
      } else if (workflow === 'architectural_line_art') {
        doEnhance = true;
        enhanceMode = req.body.enhanceMode || 'line_art';
        compFormat = req.body.format || 'png';
      } else if (Array.isArray(stepsInput)) {
        for (const s of stepsInput) {
          const key = String(typeof s === 'string' ? s : s?.stage || s?.id || '').toLowerCase();
          if (['transform', 'deskew', 'warp', 'perspective', 'rectify'].includes(key)) {
            doDeskew = true;
            if (!srcCorners) {
              srcCorners = [
                [0.12, 0.08],
                [0.88, 0.08],
                [0.94, 0.92],
                [0.06, 0.92],
              ];
            }
          }
          if (['enhance', 'filter', 'sharpen', 'line_art', 'scan_cleanup', 'tone', 'vivid_hdr', 'emboss', 'sketch', 'bw_editorial'].includes(key)) {
            doEnhance = true;
            if (typeof s === 'object' && s.mode) enhanceMode = s.mode;
            else if (['vivid_hdr', 'emboss', 'sketch', 'bw_editorial', 'sharpen', 'line_art'].includes(key)) enhanceMode = key;
          }
          if (['mood', 'color-transfer', 'colortransfer'].includes(key)) {
            doMood = true;
            if (typeof s === 'object' && s.presetName) moodPreset = s.presetName;
          }
          if (['compress', 'optimize', 'svd'].includes(key)) {
            doCompress = true;
            if (typeof s === 'object' && s.format) compFormat = s.format;
          }
        }
      }

      const hasAffineMotion =
        Boolean(matrix) ||
        Math.abs(angleDeg) > 0.01 ||
        Math.abs(scale - 1) > 0.01 ||
        Math.abs(shearX) > 0.01 ||
        flipX;
      if (doDeskew) {
        const tTrans = performance.now();
        if (Array.isArray(srcCorners) && srcCorners.length === 4) {
          working = applyPerspectiveDeskew(working, srcCorners);
        }
        if (hasAffineMotion) {
          working = applyAffineTransform(working, { matrix, angleDeg, scale, shearX, flipX });
        }
        if ((Array.isArray(srcCorners) && srcCorners.length === 4) || hasAffineMotion) {
          stagesExecuted.push('Transform');
          stageTimingsMs.Transform = Number((performance.now() - tTrans).toFixed(1));
        }
      }

      if (doEnhance) {
        const tEnh = performance.now();
        working = applyEnhanceStage(working, {
          mode: enhanceMode,
          strength: enhanceStrength,
          threshold: enhanceThreshold,
          invertEdges,
          brightness: req.body.brightness,
          contrast: req.body.contrast,
          saturation: req.body.saturation,
          sharpness: req.body.sharpness,
          denoise: req.body.denoise,
          autoLevels: req.body.autoLevels,
        });
        stagesExecuted.push('Enhance');
        stageTimingsMs.Enhance = Number((performance.now() - tEnh).toFixed(1));
      }

      if (doMood) {
        const tMood = performance.now();
        const refFile = req.files?.referenceImage?.[0];
        const referenceMatrices = refFile?.buffer
          ? await readImageBuffer(refFile.buffer, { maxDim: 320 })
          : null;
        const moodRes = applyColorMoodTransfer(working, {
          referenceMatrices,
          presetName: moodPreset,
          intensity: moodIntensity,
        });
        working = { ...working, R: moodRes.R, G: moodRes.G, B: moodRes.B };
        if (!stagesExecuted.includes('Enhance')) stagesExecuted.push('Enhance');
        stageTimingsMs.MoodTransfer = Number((performance.now() - tMood).toFixed(1));
      }

      let encoded;
      let compressionMetrics = null;
      if (doCompress) {
        const tComp = performance.now();
        const compRes = await applyCompressStage(working, {
          rank: compRank,
          dctRetention: compDct,
          format: compFormat,
          quality: compQuality,
          skipSvd,
        });
        working = compRes.tensor;
        encoded = compRes.encoded;
        compressionMetrics = compRes.metrics;
        stagesExecuted.push('Compress');
        stageTimingsMs.Compress = Number((performance.now() - tComp).toFixed(1));
      } else {
        const nativeOutFmt =
          working.format === 'jpeg' || working.format === 'jpg'
            ? 'jpeg'
            : working.format === 'webp'
            ? 'webp'
            : 'png';
        encoded = await encodeTensorToOutput(working, {
          format: req.body.format || nativeOutFmt,
          quality: compQuality,
        });
      }

      const tAnalyze = performance.now();
      const insights = analyzeImageTensor(working);
      stagesExecuted.push('Analyze');
      stageTimingsMs.Analyze = Number((performance.now() - tAnalyze).toFixed(1));

      res.json({
        workflow: workflow || 'custom_pipeline',
        stagesExecuted,
        stageTimingsMs,
        imageBase64: encoded.dataUrl,
        format: encoded.format,
        dimensions: insights.dimensions,
        fileSize: buildFileSizeMetrics(working.originalBytes, encoded.bytes),
        compression: compressionMetrics,
        insights,
        timingMs: Number((performance.now() - totalStart).toFixed(1)),
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
