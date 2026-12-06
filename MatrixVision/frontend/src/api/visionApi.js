import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 35000,
});

const blobCache = new Map();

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

export async function checkBackendHealth() {
  const { data } = await api.get('/health');
  return data;
}

/**
 * POST /api/inspect (Read + Analyze stages)
 */
export async function inspectImageRequest(imageSource, signal) {
  const { blob, filename } = await resolveUploadSource(imageSource);
  const form = createImageForm(blob, filename);
  const { data } = await api.post('/inspect', form, { signal });
  return data;
}

/**
 * POST /api/transform (Read + Transform + Analyze)
 */
export async function transformImageRequest(imageSource, params = {}, signal) {
  const { blob, filename } = await resolveUploadSource(imageSource);
  const form = createImageForm(blob, filename, params);
  const { data } = await api.post('/transform', form, { signal });
  return data;
}

/**
 * POST /api/enhance (Read + Enhance + Analyze)
 */
export async function enhanceImageRequest(imageSource, params = {}, signal) {
  const { blob, filename } = await resolveUploadSource(imageSource);
  const form = createImageForm(blob, filename, params);
  const { data } = await api.post('/enhance', form, { signal });
  return data;
}

/**
 * POST /api/compress (Read + Compress + Analyze)
 */
export async function compressImageRequest(imageSource, params = {}, signal) {
  const { blob, filename } = await resolveUploadSource(imageSource);
  const form = createImageForm(blob, filename, params);
  const { data } = await api.post('/compress', form, { signal });
  return data;
}

/**
 * POST /api/color-transfer (Color Mood Match + Analyze)
 */
export async function colorTransferRequest(
  imageSource,
  { referenceImage = null, presetName = 'warm-analog', intensity = 0.85, format = 'png' },
  signal
) {
  const { blob, filename } = await resolveUploadSource(imageSource);
  const form = createImageForm(blob, filename, { presetName, intensity, format });
  if (referenceImage) {
    const refResolved = await resolveUploadSource(referenceImage);
    form.append('referenceImage', refResolved.blob, refResolved.filename);
  }
  const { data } = await api.post('/color-transfer', form, { signal });
  return data;
}

/**
 * POST /api/pipeline (Multi-stage Read -> Transform -> Enhance -> Mood -> Compress -> Analyze)
 */
export async function executePipelineRequest(imageSource, params = {}, signal) {
  const { blob, filename } = await resolveUploadSource(imageSource);
  const form = createImageForm(blob, filename, params);
  if (params.referenceImage) {
    const refResolved = await resolveUploadSource(params.referenceImage);
    form.append('referenceImage', refResolved.blob, refResolved.filename);
  }
  const { data } = await api.post('/pipeline', form, { signal });
  return data;
}
