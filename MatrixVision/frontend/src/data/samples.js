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
    id: 'enhance',
    label: 'Enhance & Edges',
    tagline: 'Sharpen details, smooth camera grain, or extract crisp architectural edges.',
    modelName: '3×3 Spatial Convolution Kernel & Contrast Normalization',
    processSummary: 'Applies sliding-window matrix inner products and luminance percentile scaling.',
    benefitSummary: 'Sharpens text and blurred details, removes grain, and isolates structural edges cleanly.',
  },
  {
    id: 'transform',
    label: 'Perspective & Transform',
    tagline: 'Straighten tilted documents using 4 corner pins or rotate, scale, and mirror frames.',
    modelName: '3×3 Homography & 2×2 Affine Transformation Matrix',
    processSummary: 'Solves an 8×8 linear coordinate system with inverse bilinear pixel interpolation.',
    benefitSummary: 'Converts crooked phone scans and angled walls into flat, distortion-free views.',
  },
  {
    id: 'compress',
    label: 'Resize & Compress',
    tagline: 'Select an exact output resolution and shrink image weight cleanly in WebP or JPEG.',
    modelName: 'Rank-k SVD & 8×8 2D-DCT Matrix Approximation',
    processSummary: 'Retains top singular values and low-frequency DCT energy while pruning high-frequency noise.',
    benefitSummary: 'Shrinks file sizes up to 95% for fast loading while preserving crisp visual quality.',
  },
];

export const ENHANCE_PRESETS = [
  { id: 'sharpen', label: 'Crisp Sharpen' },
  { id: 'sobel', label: 'Edge Detection' },
  { id: 'line_art', label: 'Ink Sketch' },
  { id: 'gaussian', label: 'Denoise Smooth' },
];

export const RESOLUTION_PRESET_WIDTHS = [1920, 1280, 1080, 800, 640, 480, 320];
