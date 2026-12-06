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
    category: 'Architectural Photo',
    src: `${BASE}samples/pavilion.jpg`,
    recommendedWorkflow: 'filters',
    defaultCorners: [
      [0.08, 0.04],
      [0.92, 0.04],
      [0.99, 0.98],
      [0.01, 0.98],
    ],
  },
  {
    id: 'portrait-studio',
    title: 'Studio Portrait',
    subtitle: 'Rich Color Portrait',
    category: 'Color Portrait',
    src: `${BASE}samples/portrait-studio.jpg`,
    recommendedWorkflow: 'mood',
    defaultCorners: FULL_FRAME_CORNERS,
  },
  {
    id: 'document-scan',
    title: 'Tilted Scan',
    subtitle: 'Document Sheet',
    category: 'Document Scan',
    src: `${BASE}samples/document-scan.jpg`,
    recommendedWorkflow: 'transform',
    defaultCorners: DOCUMENT_DEFAULT_CORNERS,
  },
  {
    id: 'prism-flora',
    title: 'Prism & Calla',
    subtitle: 'Optical Still Life',
    category: 'Still Life',
    src: `${BASE}samples/prism-flora.jpg`,
    recommendedWorkflow: 'adjust',
    defaultCorners: FULL_FRAME_CORNERS,
  },
];

export const STUDIO_TOOLS = [
  {
    id: 'adjust',
    label: 'Tone & Clarity',
    shortLabel: 'Tone',
    tagline: 'Sculpt contrast, brightness, richness, sharpness, and smooth noise cleanly in real time.',
  },
  {
    id: 'filters',
    label: 'Filters & Art',
    shortLabel: 'Filters',
    tagline: 'Transform photos into charcoal sketches, archival ink drafts, sculpted emboss, or crisp edges.',
  },
  {
    id: 'transform',
    label: 'Warp & Deskew',
    shortLabel: 'Transform',
    tagline: 'Straighten crooked scans with 4-corner pins or rotate, scale, tilt, and mirror images smoothly.',
  },
  {
    id: 'compress',
    label: 'Resize & Optimize',
    shortLabel: 'Optimize',
    tagline: 'Pick an exact output resolution and shrink file weight cleanly in WebP or JPEG.',
  },
  {
    id: 'mood',
    label: 'Color Mood',
    shortLabel: 'Moods',
    tagline: 'Transfer curated editorial film tones or your own reference photo palette onto any shot.',
  },
  {
    id: 'color3d',
    label: '3D Color Cloud',
    shortLabel: '3D Color',
    tagline: 'Inspect your photo’s full chromatic distribution and depth relief in interactive 3D space.',
  },
];

export const ART_FILTER_PRESETS = [
  { id: 'line_art', label: 'Archival Ink' },
  { id: 'sketch', label: 'Charcoal Sketch' },
  { id: 'sobel', label: 'Studio Edges' },
  { id: 'emboss', label: 'Emboss Relief' },
  { id: 'laplacian', label: 'Glow Outlines' },
  { id: 'sharpen', label: 'Crisp Sharpen' },
  { id: 'gaussian', label: 'Soft Denoise' },
];

export const TONE_QUICK_LOOKS = [
  { id: 'custom', label: 'Custom Mix' },
  { id: 'vivid_hdr', label: 'Vivid Clarity' },
  { id: 'scan_cleanup', label: 'Clean Paper' },
  { id: 'bw_editorial', label: 'Editorial B&W' },
  { id: 'soft_film', label: 'Soft Dream' },
];

export const MOOD_PRESETS_META = [
  {
    id: 'warm-analog',
    label: 'Warm Analog',
    src: `${BASE}moods/warm-analog.jpg`,
    swatches: ['#D97757', '#E7B183', '#5E3B33'],
  },
  {
    id: 'nordic-matte',
    label: 'Nordic Matte',
    src: `${BASE}moods/nordic-matte.jpg`,
    swatches: ['#94A3B8', '#CBD5E1', '#475569'],
  },
  {
    id: 'golden-hour',
    label: 'Golden Hour',
    src: `${BASE}moods/golden-hour.jpg`,
    swatches: ['#F59E0B', '#FBBF24', '#92400E'],
  },
  {
    id: 'crisp-editorial',
    label: 'Crisp Editorial',
    src: `${BASE}moods/crisp-editorial.jpg`,
    swatches: ['#E2E8F0', '#8B5CF6', '#1E293B'],
  },
];

export const RECIPE_STEP_CATALOG = [
  { id: 'rectify', label: 'Perspective Fix' },
  { id: 'sharpen', label: 'Crispness Boost' },
  { id: 'vivid_hdr', label: 'Vivid Clarity' },
  { id: 'line_art', label: 'Archival Ink' },
  { id: 'sketch', label: 'Charcoal Sketch' },
  { id: 'bw_editorial', label: 'Editorial B&W' },
  { id: 'mood', label: 'Golden Hour Mood' },
  { id: 'svd', label: 'Web Compress' },
];

export const RESOLUTION_PRESET_WIDTHS = [1920, 1280, 1080, 800, 640, 480, 320];
