import axios from 'axios';
import { runClientFallback } from './clientEngine';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 35000,
});

const blobCache = new Map();

function shouldUseStaticFallback() {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return !import.meta.env.VITE_API_URL && host !== 'localhost' && host !== '127.0.0.1';
}

/**
 * Resolves a File, Blob, or sample URL into { blob, filename } for FormData uploads.
 */
export async function resolveUploadSource(source) {
  if (!source) throw new Error('No image selected.');

  if (source instanceof File) {
    return { blob: source, filename: source.name || 'upload.png' };
  }
  if (source instanceof Blob) {
    return { blob: source, filename: 'upload.png' };
  }
  if (typeof source === 'object' && source.file instanceof Blob) {
    return {
      blob: source.file,
      filename: source.file.name || `${source.id || 'upload'}.png`,
    };
  }

  const src = typeof source === 'string' ? source : source.src;
  const fallbackName = src?.split('/').pop() || 'sample.jpg';

  if (blobCache.has(src)) {
    return { blob: blobCache.get(src), filename: fallbackName };
  }

  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Unable to load sample image: ${src}`);
  }
  const blob = await response.blob();
  blobCache.set(src, blob);
  return { blob, filename: fallbackName };
}

function createImageForm(blob, filename, fields = {}) {
  const form = new FormData();
  form.append('image', blob, filename);
  for (const [key, val] of Object.entries(fields)) {
    if (val === undefined || val === null) continue;
    form.append(key, typeof val === 'object' ? JSON.stringify(val) : String(val));
  }
  return form;
}

async function postWithStaticFallback(endpoint, imageSource, params = {}, signal, extraFiles = {}) {
  const { blob, filename } = await resolveUploadSource(imageSource);

  if (shouldUseStaticFallback()) {
    return runClientFallback(endpoint, blob, params);
  }

  const form = createImageForm(blob, filename, params);
  for (const [field, fileSrc] of Object.entries(extraFiles)) {
    if (fileSrc) {
      const refResolved = await resolveUploadSource(fileSrc);
      form.append(field, refResolved.blob, refResolved.filename);
    }
  }

  try {
    const { data } = await api.post(endpoint, form, { signal });
    return data;
  } catch (err) {
    if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
      throw err;
    }
    if (!err?.response) {
      return runClientFallback(endpoint, blob, params);
    }
    throw err;
  }
}

export async function checkBackendHealth() {
  const { data } = await api.get('/health');
  return data;
}

/**
 * POST /api/inspect (Read + Analyze stages)
 */
export async function inspectImageRequest(imageSource, signal) {
  return postWithStaticFallback('/inspect', imageSource, {}, signal);
}

/**
 * POST /api/transform (Read + Transform + Analyze)
 */
export async function transformImageRequest(imageSource, params = {}, signal) {
  return postWithStaticFallback('/transform', imageSource, params, signal);
}

/**
 * POST /api/enhance (Read + Enhance + Analyze)
 */
export async function enhanceImageRequest(imageSource, params = {}, signal) {
  return postWithStaticFallback('/enhance', imageSource, params, signal);
}

/**
 * POST /api/compress (Read + Compress + Analyze)
 */
export async function compressImageRequest(imageSource, params = {}, signal) {
  return postWithStaticFallback('/compress', imageSource, params, signal);
}

/**
 * POST /api/inpaint (Read + Matrix Watermark/Spot Inpainting + Analyze)
 */
export async function inpaintImageRequest(imageSource, params = {}, signal) {
  return postWithStaticFallback('/inpaint', imageSource, params, signal);
}

/**
 * POST /api/color-transfer (Color Mood Match + Analyze)
 */
export async function colorTransferRequest(
  imageSource,
  { referenceImage = null, presetName = 'warm-analog', intensity = 0.85, format = 'png' },
  signal
) {
  return postWithStaticFallback(
    '/color-transfer',
    imageSource,
    { presetName, intensity, format },
    signal,
    { referenceImage }
  );
}

/**
 * POST /api/pipeline (Multi-stage Read -> Transform -> Enhance -> Mood -> Compress -> Analyze)
 */
export async function executePipelineRequest(imageSource, params = {}, signal) {
  const cleanParams = { ...params };
  const refImg = cleanParams.referenceImage;
  delete cleanParams.referenceImage;
  return postWithStaticFallback('/pipeline', imageSource, cleanParams, signal, {
    referenceImage: refImg,
  });
}
