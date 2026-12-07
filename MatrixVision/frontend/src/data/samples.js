const BASE = import.meta.env.BASE_URL || './';

export const DOCUMENT_DEFAULT_CORNERS = [
  [0.34, 0.082],
  [0.916, 0.382],
  [0.713, 0.928],
  [0.072, 0.506],
];

export const FULL_FRAME_CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

export const SAMPLE_PHOTOS = [
  {
    id: 'pavilion',
    title: 'Limestone Pavilion',
    subtitle: 'Architectural Photo',
    src: `${BASE}samples/pavilion.jpg`,
    defaultCorners: [
      [0.08, 0.04],
      [0.92, 0.04],
      [0.99, 0.98],
      [0.01, 0.98],
    ],
  },
  {
    id: 'document-scan',
    title: 'Tilted Scan',
    subtitle: 'Document Sheet',
    src: `${BASE}samples/document-scan.jpg`,
    defaultCorners: DOCUMENT_DEFAULT_CORNERS,
  },
  {
    id: 'portrait-studio',
    title: 'Studio Portrait',
    subtitle: 'Color Portrait',
    src: `${BASE}samples/portrait-studio.jpg`,
    defaultCorners: FULL_FRAME_CORNERS,
  },
];

export const STUDIO_TOOLS = [
  {
    id: 'adjust',
    label: 'Adjust & Tone',
    tagline: 'Fine-tune brightness, contrast, color saturation, and auto histogram levels.',
  },
  {
    id: 'enhance',
    label: 'Filters & Look',
    tagline: 'Apply studio photo filters: Crisp HD, Vivid Color, Portrait Glow, Warm Sun, Cool Matte, Sepia, B&W, and Denoise.',
  },
  {
    id: 'transform',
    label: 'Geometry & Crop',
    tagline: 'Straighten tilted shots with 4 corner pins, rotate, mirror horizontally, or zoom.',
  },
  {
    id: 'compress',
    label: 'Resize & Compress',
    tagline: 'Increase or reduce image resolution (up to 4K) and shrink size in WebP, JPEG, or PNG.',
  },
  {
    id: 'inpaint',
    label: 'Clean & Erase',
    tagline: 'Brush over watermarks, dates, or marks to reconstruct pixels cleanly via Laplace matrix inpainting.',
  },
];

export const ENHANCE_PRESETS = [
  { id: 'auto_enhance', label: 'Auto Enhance' },
  { id: 'sharpen', label: 'Crisp HD' },
  { id: 'vivid_hdr', label: 'Vivid' },
  { id: 'portrait_glow', label: 'Portrait Glow' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'airy_clean', label: 'Clean Airy' },
  { id: 'golden_warm', label: 'Warm Sun' },
  { id: 'cool_matte', label: 'Cool Matte' },
  { id: 'film_fade', label: 'Film Fade' },
  { id: 'low_light', label: 'Low Light' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'bw_editorial', label: 'B&W' },
  { id: 'gaussian', label: 'Denoise' },
];

export const RESOLUTION_PRESET_WIDTHS = [2560, 1920, 1280, 1080, 800, 640, 480, 320];
