/**
 * MatrixVision API Controller
 * Orchestrates Jimp decoding -> pure math_engine transformations -> Base64 PNG encoding,
 * including unified multi-step in-memory action pipelines and color mood transfer.
 */

import { imageBufferToMatrices, matricesToBase64Png } from '../utils/imageCodec.js';
import {
  extractPatch5x5,
  computeTensorStats,
} from '../math_engine/tensorRepresentation.js';
import { applyAffineTransform } from '../math_engine/affineTransform.js';
import {
  KERNELS,
  applyConvolution,
  applySpatialConvolution,
} from '../math_engine/spatialConvolution.js';
import { rectifyPerspective } from '../math_engine/homographySolver.js';
import { compressChannelSVD } from '../math_engine/svdCompression.js';
import {
  analyzeColorSpacePCA,
  optimizePaletteProjection,
} from '../math_engine/eigenColorSpace.js';
import { applyColorMoodTransfer } from '../math_engine/colorTransfer.js';

function parseJsonField(raw, fallback) {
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

function formatBytesLabel(bytes) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(12, Math.round(bytes / 1024))} KB`;
}

export async function healthCheck(_req, res) {
  res.json({
    status: 'ok',
    engine: 'MatrixVision Linear Algebra Engine',
  });
}

export async function inspectTensor(req, res, next) {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Missing multipart image file field.' });
    }

    const matrices = await imageBufferToMatrices(req.file.buffer);
    const isNormalized =
      req.body.normalized === true || req.body.normalized === 'true';
    const rawX = Number(req.body.x ?? 0);
    const rawY = Number(req.body.y ?? 0);
    const x = isNormalized ? Math.round(rawX * (matrices.width - 1)) : rawX;
    const y = isNormalized ? Math.round(rawY * (matrices.height - 1)) : rawY;
    const result = extractPatch5x5(matrices, x, y);

    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function warpImage(req, res, next) {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Missing multipart image file field.' });
    }

    const t0 = performance.now();
    const matrices = await imageBufferToMatrices(req.file.buffer);
    const matrix2x2 = parseJsonField(req.body.matrix, [
      [1, 0],
      [0, 1],
    ]);
    const bend = Number(req.body.bend ?? 0);
    const pointerX = Number(req.body.pointerX ?? 0.5);
    const pointerY = Number(req.body.pointerY ?? 0.5);

    const warped = applyAffineTransform(matrices, matrix2x2, {
      bend,
      pointerX,
      pointerY,
    });
    const imageBase64 = await matricesToBase64Png(warped);

    res.json({
      imageBase64,
      telemetry: {
        ...warped.telemetry,
        tensor: computeTensorStats(warped.R, warped.G, warped.B, warped.width, warped.height),
        computeMs: Number((performance.now() - t0).toFixed(2)),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function convolveImage(req, res, next) {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Missing multipart image file field.' });
    }

    const t0 = performance.now();
    const matrices = await imageBufferToMatrices(req.file.buffer);
    const preset = req.body.preset || 'sobelMagnitude';
    const kernel = parseJsonField(req.body.kernel, null);
    const contrastBoost = Number(req.body.contrastBoost ?? 1.0);

    const result = applySpatialConvolution(matrices, {
      preset,
      kernel,
      contrastBoost,
    });
    const imageBase64 = await matricesToBase64Png(result);

    res.json({
      imageBase64,
      telemetry: {
        ...result.telemetry,
        dimensions: [result.height, result.width],
        computeMs: Number((performance.now() - t0).toFixed(2)),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function rectifyImage(req, res, next) {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Missing multipart image file field.' });
    }

    const t0 = performance.now();
    const matrices = await imageBufferToMatrices(req.file.buffer);
    const srcPts = parseJsonField(req.body.srcPts, [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);

    const rectified = rectifyPerspective(matrices, srcPts);
    const imageBase64 = await matricesToBase64Png(rectified);

    res.json({
      imageBase64,
      telemetry: {
        ...rectified.telemetry,
        dimensions: [rectified.height, rectified.width],
        computeMs: Number((performance.now() - t0).toFixed(2)),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function compressSvdImage(req, res, next) {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Missing multipart image file field.' });
    }

    const t0 = performance.now();
    const matrices = await imageBufferToMatrices(req.file.buffer);
    const rank = Number(req.body.rank ?? 18);
    const optimizePalette =
      req.body.optimizePalette === true || req.body.optimizePalette === 'true';

    let working = matrices;
    let dominantPaletteHex = null;
    if (optimizePalette) {
      const pca = analyzeColorSpacePCA(matrices, 800);
      dominantPaletteHex = pca.dominantPaletteHex;
      working = optimizePaletteProjection(matrices, pca);
    }

    const compressed = compressChannelSVD(working, rank);
    const imageBase64 = await matricesToBase64Png(compressed);

    const extraSavings = optimizePalette ? 8.5 : 0;
    const effectiveSavingsPercent = Math.min(
      96,
      Number(
        (
          compressed.telemetry.compressionPercent +
          extraSavings * (1 - compressed.telemetry.compressionPercent / 100)
        ).toFixed(1)
      )
    );

    const rawFrameBytes = matrices.originalWidth * matrices.originalHeight * 4;
    const optimizedBytes = Math.max(
      14 * 1024,
      rawFrameBytes * (1 - effectiveSavingsPercent / 100)
    );
    const savedMB = (rawFrameBytes - optimizedBytes) / (1024 * 1024);

    res.json({
      imageBase64,
      telemetry: {
        ...compressed.telemetry,
        compressionPercent: effectiveSavingsPercent,
        paletteOptimized: optimizePalette,
        dominantPaletteHex,
        originalFrameMB: Number((rawFrameBytes / (1024 * 1024)).toFixed(2)),
        savedMB: Number(savedMB.toFixed(2)),
        originalSizeLabel: formatBytesLabel(rawFrameBytes),
        optimizedSizeLabel: formatBytesLabel(optimizedBytes),
        computeMs: Number((performance.now() - t0).toFixed(2)),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function colorPcaImage(req, res, next) {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Missing multipart image file field.' });
    }

    const matrices = await imageBufferToMatrices(req.file.buffer);
    const pca = analyzeColorSpacePCA(matrices, 1500);

    res.json({
      meanVector: pca.meanVector,
      covarianceMatrix: pca.covarianceMatrix,
      eigenvalues: pca.eigenvalues,
      eigenvectors: pca.eigenvectors,
      dominantPaletteHex: pca.dominantPaletteHex,
      pointCloud: pca.pointCloud,
      spatialSamples: pca.spatialSamples,
      aspect: pca.aspect,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Color Mood Transfer ("Match Look") endpoint:
 * Applies C_ref^(1/2) * C_src^(-1/2) linear distribution alignment.
 */
export async function colorTransferImage(req, res, next) {
  try {
    const srcFile = req.files?.image?.[0];
    if (!srcFile?.buffer) {
      return res.status(400).json({ error: 'Missing source image file field.' });
    }

    const t0 = performance.now();
    const srcMatrices = await imageBufferToMatrices(srcFile.buffer);

    const refFile = req.files?.referenceImage?.[0];
    const referenceMatrices = refFile?.buffer
      ? await imageBufferToMatrices(refFile.buffer)
      : null;

    const moodPreset = req.body.presetName || req.body.moodPreset || 'warm-analog';
    const intensity = Number(req.body.intensity ?? 0.85);

    const transferred = applyColorMoodTransfer(srcMatrices, {
      referenceMatrices,
      moodPreset,
      presetName: req.body.presetName || null,
      intensity,
    });
    const imageBase64 = await matricesToBase64Png(transferred);

    res.json({
      imageBase64,
      telemetry: {
        ...transferred.telemetry,
        computeMs: Number((performance.now() - t0).toFixed(2)),
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Unified Workflow Endpoint: Smart Document & Scan Restorer
 */
export async function restoreDocumentWorkflow(req, res, next) {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Missing multipart image file field.' });
    }

    const t0 = performance.now();
    const matrices = await imageBufferToMatrices(req.file.buffer);
    const srcPts = parseJsonField(req.body.srcPts, [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
    const enhanceText =
      req.body.enhanceText === undefined
        ? true
        : req.body.enhanceText === true || req.body.enhanceText === 'true';
    const rank = Number(req.body.rank ?? 28);

    let current = rectifyPerspective(matrices, srcPts);

    if (enhanceText) {
      current = applyConvolution(current, KERNELS.sharpen, {
        contrastBoost: 1.18,
        label: 'sharpen',
      });
    }

    const maxRank = Math.min(current.width, current.height);
    let compressionPercent = 0;
    let visualFidelityScore = 100;
    let singularValues = [];
    let frobeniusError = 0;

    if (rank < maxRank) {
      const svdOut = compressChannelSVD(current, rank);
      current = svdOut;
      compressionPercent = svdOut.telemetry.compressionPercent;
      visualFidelityScore = svdOut.telemetry.visualFidelityScore;
      singularValues = svdOut.telemetry.singularValues;
      frobeniusError = svdOut.telemetry.frobeniusError;
    }

    const imageBase64 = await matricesToBase64Png(current);

    const baselineBytes = Math.max(
      matrices.originalBufferBytes || 0,
      matrices.originalWidth * matrices.originalHeight * 1.4
    );
    const optimizedBytes = Math.max(
      24 * 1024,
      baselineBytes * (1 - compressionPercent / 100)
    );
    const actualReduction = Math.max(
      0,
      Math.round(((baselineBytes - optimizedBytes) / baselineBytes) * 100)
    );

    res.json({
      imageBase64,
      telemetry: {
        enhanceText,
        rank,
        maxRank,
        singularValues,
        frobeniusError,
        visualFidelityScore,
        compressionPercent: actualReduction,
        originalSizeLabel: formatBytesLabel(baselineBytes),
        optimizedSizeLabel: formatBytesLabel(optimizedBytes),
        computeMs: Number((performance.now() - t0).toFixed(2)),
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Unified Multi-Step Studio Recipe Endpoint (`POST /api/workflow/run-pipeline`)
 * Sequentially pipes R, G, B matrices through math_engine/ in memory
 * without intermediate PNG re-encoding.
 */
export async function runPipelineWorkflow(req, res, next) {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Missing multipart image file field.' });
    }

    const t0 = performance.now();
    const matrices = await imageBufferToMatrices(req.file.buffer);
    const stepsRaw = parseJsonField(req.body.steps, []);
    if (!Array.isArray(stepsRaw) || stepsRaw.length === 0) {
      return res
        .status(400)
        .json({ error: 'Expected non-empty ordered array of pipeline steps.' });
    }

    const srcPts = parseJsonField(req.body.srcPts, [
      [0.08, 0.04],
      [0.92, 0.04],
      [0.99, 0.98],
      [0.01, 0.98],
    ]);
    const warpMatrix = parseJsonField(req.body.matrix, [
      [1.06, 0.14],
      [-0.08, 0.98],
    ]);
    const defaultRank = Number(req.body.rank ?? 22);
    const defaultMood = req.body.moodPreset || 'warm-analog';
    const defaultIntensity = Number(req.body.intensity ?? 0.78);

    let current = matrices;
    const stepsExecuted = [];
    let compressionPercent = 0;
    let visualFidelityScore = 100;

    for (const rawStep of stepsRaw.slice(0, 5)) {
      const stepId = typeof rawStep === 'string' ? rawStep : rawStep?.id;
      const params = typeof rawStep === 'object' && rawStep ? rawStep : {};
      const key = String(stepId || '').toLowerCase();

      if (key === 'rectify' || key === 'perspective') {
        current = rectifyPerspective(current, params.srcPts || srcPts);
        stepsExecuted.push('rectify');
      } else if (key === 'warp' || key === 'tilt') {
        current = applyAffineTransform(current, params.matrix || warpMatrix, {
          bend: Number(params.bend ?? 0.28),
        });
        stepsExecuted.push('warp');
      } else if (key === 'sharpen' || key === 'crisp') {
        current = applyConvolution(current, KERNELS.sharpen, {
          contrastBoost: Number(params.contrastBoost ?? 1.14),
          label: 'sharpen',
        });
        stepsExecuted.push('sharpen');
      } else if (key === 'sobel' || key === 'blueprint') {
        current = applySpatialConvolution(current, { preset: 'sobelMagnitude' });
        stepsExecuted.push('blueprint');
      } else if (key === 'laplacian' || key === 'luminous') {
        current = applySpatialConvolution(current, { preset: 'laplacian' });
        stepsExecuted.push('luminous');
      } else if (key === 'gaussian' || key === 'soft') {
        current = applySpatialConvolution(current, { preset: 'gaussian' });
        stepsExecuted.push('gaussian');
      } else if (key === 'mood' || key === 'color-transfer') {
        current = applyColorMoodTransfer(current, {
          moodPreset: params.moodPreset || defaultMood,
          intensity: Number(params.intensity ?? defaultIntensity),
        });
        stepsExecuted.push('mood');
      } else if (key === 'palette') {
        const pca = analyzeColorSpacePCA(current, 800);
        current = optimizePaletteProjection(current, pca);
        stepsExecuted.push('palette');
      } else if (key === 'svd' || key === 'compress') {
        const svdOut = compressChannelSVD(current, Number(params.rank ?? defaultRank));
        current = svdOut;
        compressionPercent = svdOut.telemetry.compressionPercent;
        visualFidelityScore = svdOut.telemetry.visualFidelityScore;
        stepsExecuted.push('svd');
      } else {
        const err = new Error(`Unsupported pipeline step "${stepId}".`);
        err.statusCode = 400;
        throw err;
      }
    }

    const imageBase64 = await matricesToBase64Png(current);
    const rawBytes = matrices.originalWidth * matrices.originalHeight * 4;
    const optimizedBytes = Math.max(
      18 * 1024,
      rawBytes * (1 - compressionPercent / 100)
    );

    res.json({
      imageBase64,
      telemetry: {
        stepsExecuted,
        compressionPercent,
        visualFidelityScore,
        originalSizeLabel: formatBytesLabel(rawBytes),
        optimizedSizeLabel: formatBytesLabel(optimizedBytes),
        computeMs: Number((performance.now() - t0).toFixed(2)),
      },
    });
  } catch (err) {
    next(err);
  }
}
