import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Upload,
  Download,
  MoveHorizontal,
  Sparkles,
  RotateCcw,
  RotateCw,
  Check,
  ImagePlus,
  Undo2,
  Redo2,
  Eye,
  ChevronDown,
  ZoomIn,
  ZoomOut,
  Copy,
  Search,
  Columns2,
  FlipHorizontal2,
  FolderPlus,
} from 'lucide-react';
import {
  SAMPLE_PHOTOS,
  STUDIO_TOOLS,
  ART_FILTER_PRESETS,
  TONE_QUICK_LOOKS,
  RESOLUTION_PRESET_WIDTHS,
  FULL_FRAME_CORNERS,
  DOCUMENT_DEFAULT_CORNERS,
} from '../data/samples';
import {
  inspectImageRequest,
  transformImageRequest,
  enhanceImageRequest,
  compressImageRequest,
  colorTransferRequest,
  executePipelineRequest,
} from '../api/visionApi';
import EffectDock from './EffectDock';
import WarpHandleOverlay from './WarpHandleOverlay';
import PerspectivePinsOverlay from './PerspectivePinsOverlay';
import ColorDepth3DStage from './ColorDepth3DStage';
import MoodTransferPanel from './MoodTransferPanel';
import RecipeStrip from './RecipeStrip';
import BatchDrawer from './BatchDrawer';
import ImageInsightsStrip from './ImageInsightsStrip';
import useEditHistory from '../hooks/useEditHistory';

const ALLOWED_IMAGE_EXT = /\.(png|jpe?g|webp|tiff?|gif|avif|bmp)$/i;

export default function HeroCurtainStage({
  activePhoto,
  uploadedPhotos,
  onSelectPhoto,
  onUploadFile,
  activeTool,
  onSelectTool,
  isExpanded,
  stageContainerRef,
  onNotify,
  batchSignal = 0,
  onBatchCountChange,
}) {
  const fileInputRef = useRef(null);
  const batchInputRef = useRef(null);
  const frameRef = useRef(null);
  const threeCanvasRef = useRef(null);
  const isDraggingSplitRef = useRef(false);
  const lastValidPhotoRef = useRef(activePhoto);

  const inFlightRef = useRef(false);
  const pendingTaskRef = useRef(null);
  const abortControllerRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const shimmerTimerRef = useRef(null);

  // Compare View State ('split' | 'loupe' | 'side')
  const [compareView, setCompareView] = useState('split');
  const [splitPercent, setSplitPercent] = useState(50);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [loupePos, setLoupePos] = useState({ x: 52, y: 46 });

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [processedBase64, setProcessedBase64] = useState('');
  const [outputFormat, setOutputFormat] = useState('png');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRecipeRunning, setIsRecipeRunning] = useState(false);
  const [shimmerPulse, setShimmerPulse] = useState(false);
  const [isSliderScrubbing, setIsSliderScrubbing] = useState(false);
  const [exportedFlag, setExportedFlag] = useState(false);
  const [isPeekingOriginal, setIsPeekingOriginal] = useState(false);
  const [copiedHex, setCopiedHex] = useState('');

  // Live Stage 5 Insights + Stage 1/4 File Size Metrics
  const [insights, setInsights] = useState(null);
  const [fileSize, setFileSize] = useState(null);
  const [activeStages, setActiveStages] = useState(['Read', 'Analyze']);

  // Tool 1: Tone & Clarity ('adjust')
  const [toneLook, setToneLook] = useState('custom');
  const [brightness, setBrightness] = useState(4);
  const [contrast, setContrast] = useState(14);
  const [saturation, setSaturation] = useState(1.12);
  const [sharpness, setSharpness] = useState(0.45);
  const [denoise, setDenoise] = useState(0);
  const [autoLevels, setAutoLevels] = useState(true);

  // Tool 2: Filters & Art ('filters')
  const [artPreset, setArtPreset] = useState('line_art');
  const [artStrength, setArtStrength] = useState(1.05);
  const [artThreshold, setArtThreshold] = useState(16);

  // Tool 3: Warp & Deskew ('transform')
  const [transformTab, setTransformTab] = useState('deskew');
  const [corners, setCorners] = useState(
    activePhoto?.defaultCorners || FULL_FRAME_CORNERS
  );
  const [cleanScan, setCleanScan] = useState(true);
  const [rotate90Deg, setRotate90Deg] = useState(0);
  const [affineAngle, setAffineAngle] = useState(12);
  const [affineScale, setAffineScale] = useState(1.0);
  const [affineShear, setAffineShear] = useState(0);
  const [affineFlip, setAffineFlip] = useState(false);
  const [warpHandle, setWarpHandle] = useState({ x: 0.56, y: 0.46 });

  // Tool 4: Resize & Optimize ('compress')
  const [optimizerQuality, setOptimizerQuality] = useState(74);
  const [optimizerFormat, setOptimizerFormat] = useState('webp');
  const [resolutionPreset, setResolutionPreset] = useState('original');
  const [customWidthDraft, setCustomWidthDraft] = useState('800');
  const [customHeightDraft, setCustomHeightDraft] = useState('600');
  const [appliedCustomRes, setAppliedCustomRes] = useState({ width: 800, height: 600 });

  // Tool 5: Color Mood ('mood')
  const [moodPreset, setMoodPreset] = useState('golden-hour');
  const [customMoodRef, setCustomMoodRef] = useState(null);
  const [moodIntensity, setMoodIntensity] = useState(0.85);

  // Tool 6: 3D Color Cloud ('color3d')
  const [pcaData, setPcaData] = useState(null);
  const [depthViewMode, setDepthViewMode] = useState('spectrum');
  const [depthRelief, setDepthRelief] = useState(0.75);
  const [depthZoom, setDepthZoom] = useState(1.0);
  const [depthResetSignal, setDepthResetSignal] = useState(0);

  // Batch Queue
  const [batchItems, setBatchItems] = useState([]);

  const {
    canUndo,
    canRedo,
    pushState,
    attachImageToLatest,
    undo: popUndo,
    redo: popRedo,
    finishRestore,
  } = useEditHistory();

  // Trigger batch file picker from top Navbar
  useEffect(() => {
    if (batchSignal > 0) {
      batchInputRef.current?.click();
    }
  }, [batchSignal]);

  useEffect(() => {
    onBatchCountChange?.(batchItems.length);
  }, [batchItems.length, onBatchCountChange]);

  // Reset corner & angle coordinates when active photo switches
  useEffect(() => {
    setCorners(activePhoto?.defaultCorners || FULL_FRAME_CORNERS);
    setRotate90Deg(0);
    setResolutionPreset('original');
    if (activePhoto?.id === 'document-scan') {
      setTransformTab('deskew');
    }
  }, [activePhoto]);

  // Keep split curtain natural per tool
  useEffect(() => {
    if (activeTool === 'transform' || activeTool === 'color3d') {
      setSplitPercent((prev) => (prev < 10 || prev > 38 ? 22 : prev));
    } else {
      setSplitPercent((prev) => (prev < 24 ? 50 : prev));
    }
  }, [activeTool]);

  const applyHistoryEntry = useCallback(
    (entry) => {
      if (!entry) return;
      const p = entry.params || {};
      if (entry.effect && entry.effect !== activeTool) {
        onSelectTool(entry.effect);
      }
      if (p.toneLook) setToneLook(p.toneLook);
      if (typeof p.brightness === 'number') setBrightness(p.brightness);
      if (typeof p.contrast === 'number') setContrast(p.contrast);
      if (typeof p.saturation === 'number') setSaturation(p.saturation);
      if (typeof p.sharpness === 'number') setSharpness(p.sharpness);
      if (typeof p.denoise === 'number') setDenoise(p.denoise);
      if (p.artPreset) setArtPreset(p.artPreset);
      if (typeof p.artStrength === 'number') setArtStrength(p.artStrength);
      if (p.corners) setCorners(p.corners);
      if (typeof p.affineAngle === 'number') setAffineAngle(p.affineAngle);
      if (typeof p.affineScale === 'number') setAffineScale(p.affineScale);
      if (typeof p.optimizerQuality === 'number') setOptimizerQuality(p.optimizerQuality);
      if (p.resolutionPreset) setResolutionPreset(p.resolutionPreset);
      if (p.moodPreset) setMoodPreset(p.moodPreset);
      if (entry.imageBase64) setProcessedBase64(entry.imageBase64);
      setTimeout(() => finishRestore(), 60);
    },
    [activeTool, onSelectTool, finishRestore]
  );

  const handleUndo = useCallback(() => {
    const entry = popUndo();
    if (!entry) return;
    applyHistoryEntry(entry);
    onNotify?.('Undid last edit', 'sparkle');
  }, [popUndo, applyHistoryEntry, onNotify]);

  const handleRedo = useCallback(() => {
    const entry = popRedo();
    if (!entry) return;
    applyHistoryEntry(entry);
    onNotify?.('Redid edit', 'sparkle');
  }, [popRedo, applyHistoryEntry, onNotify]);

  const handleReset = useCallback(() => {
    setToneLook('custom');
    setBrightness(4);
    setContrast(14);
    setSaturation(1.12);
    setSharpness(0.45);
    setDenoise(0);
    setAutoLevels(true);
    setArtPreset('line_art');
    setArtStrength(1.05);
    setArtThreshold(16);
    setCorners(activePhoto?.defaultCorners || FULL_FRAME_CORNERS);
    setCleanScan(true);
    setRotate90Deg(0);
    setAffineAngle(0);
    setAffineScale(1.0);
    setAffineShear(0);
    setAffineFlip(false);
    setWarpHandle({ x: 0.5, y: 0.5 });
    setOptimizerQuality(74);
    setOptimizerFormat('webp');
    setResolutionPreset('original');
    setMoodPreset('golden-hour');
    setCustomMoodRef(null);
    setMoodIntensity(0.85);
    setSplitPercent(activeTool === 'transform' ? 22 : 50);
    onNotify?.('Reset workspace controls to defaults', 'sparkle');
  }, [activePhoto, activeTool, onNotify]);

  // Hold Space to Peek Original + Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' && e.target.type !== 'range') return;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPeekingOriginal(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };

    const onKeyUp = (e) => {
      if (e.code === 'Space') setIsPeekingOriginal(false);
    };
    const onBlur = () => setIsPeekingOriginal(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleUndo, handleRedo]);

  const triggerShimmer = useCallback(() => {
    setShimmerPulse(false);
    requestAnimationFrame(() => setShimmerPulse(true));
    clearTimeout(shimmerTimerRef.current);
    shimmerTimerRef.current = setTimeout(() => setShimmerPulse(false), 760);
  }, []);

  const runBackendTask = useCallback(
    async (taskFn) => {
      if (inFlightRef.current) {
        pendingTaskRef.current = taskFn;
        return;
      }

      inFlightRef.current = true;
      setIsSyncing(true);

      let currentTask = taskFn;
      while (currentTask) {
        pendingTaskRef.current = null;
        abortControllerRef.current?.abort();
        const controller = new AbortController();
        abortControllerRef.current = controller;

        try {
          await currentTask(controller.signal);
          lastValidPhotoRef.current = activePhoto;
          triggerShimmer();
        } catch (err) {
          if (err?.name !== 'CanceledError' && err?.code !== 'ERR_CANCELED') {
            const msg =
              err?.response?.data?.error ||
              err?.message ||
              'Unable to process image on MatrixVision backend.';
            onNotify?.(msg, 'error');
            if (
              activePhoto?.file &&
              lastValidPhotoRef.current &&
              lastValidPhotoRef.current.id !== activePhoto.id
            ) {
              onSelectPhoto(lastValidPhotoRef.current);
            }
          }
        }
        currentTask = pendingTaskRef.current;
      }

      inFlightRef.current = false;
      setIsSyncing(false);
      setIsSliderScrubbing(false);
    },
    [activePhoto, onSelectPhoto, onNotify, triggerShimmer]
  );

  const syncInsightsResponse = useCallback(
    (res, fallbackFormat = 'png') => {
      if (res?.imageBase64) {
        setProcessedBase64(res.imageBase64);
        setOutputFormat(res.format || fallbackFormat);
        attachImageToLatest(res.imageBase64);
      }
      if (res?.insights) {
        setInsights(res.insights);
        if (res.insights.pointCloud) setPcaData(res.insights);
      } else if (res?.pointCloud) {
        setInsights(res);
        setPcaData(res);
      }
      if (res?.fileSize) setFileSize(res.fileSize);
      if (res?.stagesExecuted) setActiveStages(res.stagesExecuted);
    },
    [attachImageToLatest]
  );

  // Execute active image processing studio operation via REST API
  useEffect(() => {
    const source = activePhoto?.file || activePhoto?.src;
    if (!source) return;

    pushState({
      effect: activeTool,
      params: {
        photoId: activePhoto?.id,
        toneLook,
        brightness,
        contrast,
        saturation,
        sharpness,
        denoise,
        autoLevels,
        artPreset,
        artStrength,
        artThreshold,
        transformTab,
        corners,
        cleanScan,
        rotate90Deg,
        affineAngle,
        affineScale,
        affineShear,
        affineFlip,
        optimizerQuality,
        optimizerFormat,
        resolutionPreset,
        appliedCustomRes,
        moodPreset,
        moodIntensity,
      },
    });

    const delayMs = isSliderScrubbing ? 150 : 0;
    clearTimeout(debounceTimerRef.current);

    debounceTimerRef.current = setTimeout(() => {
      if (activeTool === 'adjust') {
        const params =
          toneLook === 'custom'
            ? {
                mode: 'tone_adjust',
                brightness,
                contrast,
                saturation,
                sharpness,
                denoise,
                autoLevels,
                format: 'png',
              }
            : {
                mode: toneLook,
                strength: 1.0,
                format: 'png',
              };
        runBackendTask(async (signal) => {
          const res = await enhanceImageRequest(source, params, signal);
          syncInsightsResponse(res, 'png');
        });
      } else if (activeTool === 'filters') {
        runBackendTask(async (signal) => {
          const res = await enhanceImageRequest(
            source,
            {
              mode: artPreset,
              strength: artStrength,
              threshold: artThreshold,
              normalizeContrast: true,
              format: 'png',
            },
            signal
          );
          syncInsightsResponse(res, 'png');
        });
      } else if (activeTool === 'transform') {
        if (transformTab === 'deskew') {
          runBackendTask(async (signal) => {
            const res = await executePipelineRequest(
              source,
              {
                workflow: 'smart_document_restore',
                srcCorners: corners,
                angleDeg: rotate90Deg,
                applyTransform: true,
                applyEnhance: cleanScan,
                enhanceMode: 'scan_cleanup',
                applyCompress: false,
                format: 'png',
              },
              signal
            );
            syncInsightsResponse(res, 'png');
          });
        } else {
          runBackendTask(async (signal) => {
            const res = await transformImageRequest(
              source,
              {
                angleDeg: affineAngle,
                scale: affineScale,
                shearX: affineShear,
                flipX: affineFlip,
                format: 'png',
              },
              signal
            );
            syncInsightsResponse(res, 'png');
          });
        }
      } else if (activeTool === 'compress') {
        const mappedRank = Math.round(10 + ((optimizerQuality - 35) / 57) * 30);
        const mappedDct = Number((0.55 + ((optimizerQuality - 35) / 57) * 0.4).toFixed(2));
        const compParams = {
          rank: mappedRank,
          quality: optimizerQuality,
          dctRetention: mappedDct,
          format: optimizerFormat,
        };
        if (resolutionPreset === 'original') {
          compParams.resolutionScale = 1;
        } else if (resolutionPreset === 'custom') {
          compParams.targetWidth = appliedCustomRes.width;
          compParams.targetHeight = appliedCustomRes.height;
          compParams.exactDimensions = true;
        } else {
          compParams.targetWidth = Number(resolutionPreset);
        }

        runBackendTask(async (signal) => {
          const res = await compressImageRequest(source, compParams, signal);
          syncInsightsResponse(res, optimizerFormat);
        });
      } else if (activeTool === 'mood') {
        runBackendTask(async (signal) => {
          const res = await colorTransferRequest(
            source,
            {
              referenceImage: customMoodRef?.file || null,
              presetName: moodPreset,
              intensity: moodIntensity,
              format: 'png',
            },
            signal
          );
          syncInsightsResponse(res, 'png');
        });
      } else if (activeTool === 'color3d') {
        runBackendTask(async (signal) => {
          const res = await inspectImageRequest(source, signal);
          syncInsightsResponse(res, 'png');
        });
      }
    }, delayMs);

    return () => clearTimeout(debounceTimerRef.current);
  }, [
    activePhoto,
    activeTool,
    toneLook,
    brightness,
    contrast,
    saturation,
    sharpness,
    denoise,
    autoLevels,
    artPreset,
    artStrength,
    artThreshold,
    transformTab,
    corners,
    cleanScan,
    rotate90Deg,
    affineAngle,
    affineScale,
    affineShear,
    affineFlip,
    optimizerQuality,
    optimizerFormat,
    resolutionPreset,
    appliedCustomRes,
    moodPreset,
    customMoodRef,
    moodIntensity,
    isSliderScrubbing,
    runBackendTask,
    pushState,
    syncInsightsResponse,
  ]);

  const handleRunRecipe = useCallback(
    async (steps, recipeName) => {
      const source = activePhoto?.file || activePhoto?.src;
      if (!source || !steps?.length) return;

      setIsRecipeRunning(true);
      await runBackendTask(async (signal) => {
        const res = await executePipelineRequest(
          source,
          {
            steps,
            srcCorners: corners,
            angleDeg: rotate90Deg,
            moodPreset,
            intensity: moodIntensity,
            rank: 24,
            quality: optimizerQuality,
            format: steps.includes('svd') || steps.includes('compress') ? optimizerFormat : 'png',
          },
          signal
        );
        syncInsightsResponse(res, res?.format || 'png');
        onNotify?.(`Applied "${recipeName || 'Custom Recipe'}" cleanly`, 'sparkle');
      });
      setIsRecipeRunning(false);
    },
    [
      activePhoto,
      corners,
      rotate90Deg,
      moodPreset,
      moodIntensity,
      optimizerQuality,
      optimizerFormat,
      runBackendTask,
      syncInsightsResponse,
      onNotify,
    ]
  );

  const handleBatchFiles = useCallback(
    async (fileList) => {
      const files = Array.from(fileList || [])
        .filter(
          (f) =>
            f.size > 0 &&
            f.size <= 15 * 1024 * 1024 &&
            ((f.type && f.type.startsWith('image/')) || ALLOWED_IMAGE_EXT.test(f.name))
        )
        .slice(0, 5);

      if (files.length === 0) {
        onNotify?.('Select valid image files (PNG, JPEG, WebP) up to 15 MB each.', 'error');
        return;
      }

      const initialItems = files.map((file, idx) => {
        const objectUrl = URL.createObjectURL(file);
        return {
          id: `batch-${Date.now()}-${idx}`,
          name: file.name,
          file,
          src: objectUrl,
          previewUrl: objectUrl,
          status: 'processing',
          resultBase64: '',
        };
      });
      setBatchItems(initialItems);

      for (const item of initialItems) {
        try {
          const res = await compressImageRequest(item.file, {
            rank: 24,
            quality: optimizerQuality,
            format: optimizerFormat,
          });
          setBatchItems((prev) =>
            prev.map((row) =>
              row.id === item.id
                ? {
                    ...row,
                    status: 'done',
                    resultBase64: res?.imageBase64 || item.src,
                    savingsPercent: Math.max(0, Math.round(res?.fileSize?.savedPercent ?? 0)),
                    optimizedSizeLabel: res?.fileSize?.compressedSizeLabel || 'Optimized',
                  }
                : row
            )
          );
        } catch {
          setBatchItems((prev) =>
            prev.map((row) => (row.id === item.id ? { ...row, status: 'error' } : row))
          );
        }
      }
      onNotify?.(`Processed ${files.length} batch photos`, 'check');
    },
    [optimizerQuality, optimizerFormat, onNotify]
  );

  const updateSplitFromClientX = useCallback((clientX) => {
    if (!frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(rect.width, 1)) * 100;
    setSplitPercent(Math.max(0, Math.min(100, pct)));
  }, []);

  const handleSplitPointerDown = (e) => {
    e.stopPropagation();
    isDraggingSplitRef.current = true;
    setIsDraggingSplit(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handleStagePointerMove = (e) => {
    if (isDraggingSplitRef.current) {
      updateSplitFromClientX(e.clientX);
    } else if (compareView === 'loupe' && frameRef.current) {
      const rect = frameRef.current.getBoundingClientRect();
      const x = Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100));
      const y = Math.max(10, Math.min(90, ((e.clientY - rect.top) / rect.height) * 100));
      setLoupePos({ x, y });
    }
  };

  const handleStagePointerUp = (e) => {
    isDraggingSplitRef.current = false;
    setIsDraggingSplit(false);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWarpDrag = (pos) => {
    setWarpHandle(pos);
    setIsSliderScrubbing(true);
    setAffineAngle(Math.round((pos.x - 0.5) * 90));
    setAffineShear(Number(((pos.y - 0.5) * 0.6).toFixed(2)));
  };

  const validateAndLoadFile = (file) => {
    if (!file) return;
    if (file.size === 0) {
      onNotify?.('Selected file is empty. Please choose a valid image.', 'error');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      onNotify?.('File exceeds the 15 MB studio upload limit.', 'error');
      return;
    }
    const looksLikeImage =
      (file.type && file.type.startsWith('image/')) || ALLOWED_IMAGE_EXT.test(file.name);
    if (!looksLikeImage) {
      onNotify?.(
        `Unsupported file "${file.name}". Please upload PNG, JPEG, WebP, or TIFF.`,
        'error'
      );
      return;
    }
    onUploadFile(file);
    onNotify?.(`Loaded "${file.name}" into studio`, 'check');
  };

  const handleFileDrop = (e) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer?.files?.length > 1) {
      handleBatchFiles(e.dataTransfer.files);
    } else {
      validateAndLoadFile(e.dataTransfer?.files?.[0]);
    }
  };

  const handleFileChange = (e) => {
    validateAndLoadFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleCopyHex = async (hex) => {
    try {
      await navigator.clipboard?.writeText(hex);
    } catch {
      // Ignore clipboard permission errors
    }
    setCopiedHex(hex);
    onNotify?.(`Copied ${hex} swatch`, 'check');
    setTimeout(() => setCopiedHex(''), 1400);
  };

  const handleDownload = () => {
    let dataUrl = processedBase64 || activePhoto.src;
    let ext = outputFormat === 'jpeg' ? 'jpg' : outputFormat || 'png';
    if (activeTool === 'color3d' && threeCanvasRef.current) {
      dataUrl = threeCanvasRef.current.toDataURL('image/png');
      ext = 'png';
    }
    const link = document.createElement('a');
    link.download = `matrixvision-${activePhoto.id}-${activeTool}.${ext}`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setExportedFlag(true);
    onNotify?.(`Downloaded ${ext.toUpperCase()} output`, 'check');
    setTimeout(() => setExportedFlag(false), 1800);
  };

  const activeMeta = STUDIO_TOOLS.find((t) => t.id === activeTool);
  const effectiveSplit = isPeekingOriginal ? 100 : compareView === 'side' ? 50 : splitPercent;
  const downloadLabel =
    activeTool === 'color3d'
      ? 'Snapshot PNG'
      : `Download ${(outputFormat || 'png').toUpperCase()}`;

  return (
    <section
      id="explore"
      ref={stageContainerRef}
      className={`relative pt-8 sm:pt-11 pb-20 px-4 sm:px-8 transition-all duration-500 ${
        isExpanded ? 'pt-4 pb-12' : ''
      }`}
    >
      {/* Ambient Lavender & Cream Lighting */}
      <div className="pointer-events-none absolute inset-x-0 -top-12 h-[660px] overflow-hidden -z-10">
        <div
          className="ambient-orb-1 absolute left-1/2 -translate-x-[68%] top-8 w-[540px] h-[540px] rounded-full opacity-75 blur-[95px]"
          style={{
            background:
              'radial-gradient(circle, rgba(221,214,254,0.82) 0%, rgba(237,233,254,0.42) 55%, rgba(250,249,246,0) 80%)',
          }}
        />
        <div
          className="ambient-orb-2 absolute left-1/2 -translate-x-[15%] top-20 w-[480px] h-[480px] rounded-full opacity-70 blur-[90px]"
          style={{
            background:
              'radial-gradient(circle, rgba(237,233,254,0.86) 0%, rgba(243,232,255,0.38) 55%, rgba(250,249,246,0) 80%)',
          }}
        />
      </div>

      {/* Studio Header & Clean Upload Action */}
      <AnimatePresence initial={false}>
        {!isExpanded && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="max-w-4xl mx-auto text-center mb-7 sm:mb-8"
          >
            <h1 className="font-display text-[34px] sm:text-[50px] lg:text-[56px] font-extrabold tracking-[-0.03em] leading-[1.06] text-[#0F172A]">
              MatrixVision Studio
            </h1>

            <p className="mt-3 max-w-2xl mx-auto text-[15px] sm:text-[17px] text-slate-600 leading-relaxed font-normal">
              {activeMeta?.tagline}
            </p>

            {/* Upload Controls (Hidden input + Upload + Compact Sample Switcher + Batch) */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileChange}
                className="hidden"
              />
              <input
                ref={batchInputRef}
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => {
                  if (e.target.files?.length) handleBatchFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />

              <motion.button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 450, damping: 26 }}
                className="liquid-glass-dark-pill text-white px-5 py-2.5 rounded-full inline-flex items-center gap-2 text-[13.5px] font-semibold cursor-pointer"
              >
                <Upload className="w-4 h-4 text-violet-300" />
                <span>Upload Photo</span>
              </motion.button>

              <button
                type="button"
                onClick={() => batchInputRef.current?.click()}
                className="liquid-glass-pill px-4 py-2.5 rounded-full inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-800 hover:bg-white cursor-pointer"
              >
                <FolderPlus className="w-4 h-4 text-violet-600" />
                <span>Batch (Up to 5)</span>
              </button>

              {/* Compact Sample Selector Dropdown */}
              <div className="relative flex items-center">
                <select
                  aria-label="Choose Built-in Preset"
                  value={SAMPLE_PHOTOS.some((s) => s.id === activePhoto.id) ? activePhoto.id : ''}
                  onChange={(e) => {
                    const found = SAMPLE_PHOTOS.find((s) => s.id === e.target.value);
                    if (found) onSelectPhoto(found);
                  }}
                  className="appearance-none liquid-glass-pill pl-4 pr-9 py-2.5 rounded-full text-[13px] font-semibold text-slate-700 hover:bg-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-violet-400/50"
                >
                  {!SAMPLE_PHOTOS.some((s) => s.id === activePhoto.id) && (
                    <option value="">Custom Upload</option>
                  )}
                  {SAMPLE_PHOTOS.map((s) => (
                    <option key={s.id} value={s.id}>
                      Sample: {s.title}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-3" />
              </div>

              {uploadedPhotos.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {uploadedPhotos.map((sample) => {
                    const selected = sample.id === activePhoto.id;
                    return (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => onSelectPhoto(sample)}
                        className={`flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full text-[12px] font-medium cursor-pointer ${
                          selected
                            ? 'liquid-glass-elevated ring-2 ring-violet-400/50 text-slate-950 font-semibold'
                            : 'liquid-glass text-slate-600 hover:text-slate-950'
                        }`}
                      >
                        <img
                          src={sample.src}
                          alt={sample.title}
                          className="w-5 h-5 rounded-full object-cover border border-white/90"
                        />
                        <span>{sample.title}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Studio Frame */}
      <div className={`${isExpanded ? 'max-w-6xl' : 'max-w-5xl'} mx-auto`}>
        <motion.div
          layout
          transition={{ type: 'spring', stiffness: 280, damping: 30 }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={handleFileDrop}
          className={`liquid-glass-elevated specular-rim rounded-[32px] p-2.5 sm:p-3.5 relative transition-shadow ${
            shimmerPulse ? 'glass-shimmer-pulse' : ''
          }`}
        >
          {shimmerPulse && <div className="refractive-border-sweep" />}

          <div
            ref={frameRef}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            style={{
              aspectRatio: '3 / 2',
              maxHeight: isExpanded ? '72vh' : '560px',
            }}
            className={`relative w-full mx-auto rounded-[22px] overflow-hidden bg-[#F5F3EE] select-none touch-none shadow-[inset_0_1px_2px_rgba(15,23,42,0.06)] ${
              compareView === 'loupe' && activeTool !== 'color3d' ? 'cursor-none' : ''
            }`}
          >
            {/* Left / Full Background Layer: Original Image */}
            {compareView === 'side' && activeTool !== 'color3d' ? (
              <div className="absolute inset-0 flex">
                <div className="w-1/2 h-full relative overflow-hidden border-r-2 border-white/95">
                  <img
                    src={activePhoto.src}
                    alt={`${activePhoto.title} original`}
                    draggable={false}
                    className="w-full h-full object-cover pointer-events-none"
                  />
                </div>
                <div className="w-1/2 h-full relative overflow-hidden">
                  <img
                    src={isPeekingOriginal ? activePhoto.src : processedBase64 || activePhoto.src}
                    alt={activeMeta?.label || 'Processed frame'}
                    draggable={false}
                    className="w-full h-full object-cover pointer-events-none"
                  />
                </div>
              </div>
            ) : (
              <>
                <img
                  src={activePhoto.src}
                  alt={activePhoto.title}
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />

                {/* Right / Processed Layer */}
                <div
                  className={`absolute inset-0 w-full h-full ${
                    isDraggingSplit ? '' : 'transition-[clip-path,opacity] duration-200 ease-out'
                  }`}
                  style={{
                    clipPath:
                      compareView === 'loupe' && activeTool !== 'color3d'
                        ? 'inset(0 0 0 0)'
                        : `inset(0 0 0 ${effectiveSplit}%)`,
                    opacity: isPeekingOriginal ? 0 : 1,
                  }}
                >
                  {activeTool === 'color3d' ? (
                    <ColorDepth3DStage
                      pcaData={pcaData}
                      viewMode={depthViewMode}
                      depthRelief={depthRelief}
                      zoomLevel={depthZoom}
                      resetSignal={depthResetSignal}
                      canvasRefOut={threeCanvasRef}
                    />
                  ) : processedBase64 ? (
                    <img
                      src={processedBase64}
                      alt={activeMeta?.label || 'Processed output'}
                      draggable={false}
                      className="w-full h-full object-cover pointer-events-none"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-violet-50 via-[#FAF9F6] to-violet-100/70" />
                  )}
                </div>

                {/* Live Optical Magnifying Glass Loupe (when Compare Mode = Loupe) */}
                {compareView === 'loupe' &&
                  activeTool !== 'color3d' &&
                  !isPeekingOriginal &&
                  processedBase64 && (
                    <div
                      style={{
                        left: `${loupePos.x}%`,
                        top: `${loupePos.y}%`,
                        backgroundImage: `url(${processedBase64})`,
                        backgroundSize: '250%',
                        backgroundPosition: `${loupePos.x}% ${loupePos.y}%`,
                      }}
                      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-[144px] h-[144px] rounded-full border-[3px] border-white/95 shadow-[inset_0_2px_10px_rgba(255,255,255,0.9),0_20px_44px_rgba(15,23,42,0.3)] z-20"
                    />
                  )}
              </>
            )}

            {/* Interactive Overlays for Transform Studio */}
            {activeTool === 'transform' && transformTab === 'deskew' && !isPeekingOriginal && (
              <PerspectivePinsOverlay
                corners={corners}
                onChangeCorners={setCorners}
                frameRef={frameRef}
              />
            )}
            {activeTool === 'transform' && transformTab === 'affine' && !isPeekingOriginal && (
              <WarpHandleOverlay
                handlePos={warpHandle}
                onChangeWarp={handleWarpDrag}
                frameRef={frameRef}
              />
            )}

            {/* Top Overlay Pill Bar */}
            <div className="absolute top-3.5 inset-x-3.5 flex flex-wrap items-center justify-between gap-2 pointer-events-none z-30">
              <div className="flex items-center gap-2">
                {(compareView !== 'loupe' || isPeekingOriginal) && effectiveSplit > 8 && (
                  <span className="liquid-glass-pill px-3 py-1 rounded-full text-[11.5px] font-semibold text-slate-800 tracking-tight">
                    {isPeekingOriginal ? 'Original (Space)' : 'Original'}
                  </span>
                )}
                {!isPeekingOriginal && effectiveSplit < 92 && (
                  <span className="liquid-glass-pill px-3 py-1 rounded-full text-[11.5px] font-semibold text-violet-700 tracking-tight inline-flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3" />
                    <span>{activeMeta?.label}</span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full transition-opacity ${
                        isSyncing || isRecipeRunning
                          ? 'bg-violet-500 animate-ping opacity-100'
                          : 'opacity-0'
                      }`}
                    />
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
                <div className="liquid-glass-pill rounded-full p-0.5 flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={!canUndo}
                    className="p-1.5 rounded-full hover:bg-white text-slate-700 disabled:opacity-35 cursor-pointer"
                    title="Undo (Ctrl+Z)"
                    aria-label="Undo"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={!canRedo}
                    className="p-1.5 rounded-full hover:bg-white text-slate-700 disabled:opacity-35 cursor-pointer"
                    title="Redo (Ctrl+Y)"
                    aria-label="Redo"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleReset}
                  className="liquid-glass-pill px-3 py-1.5 rounded-full text-[12px] font-semibold text-slate-700 hover:bg-white inline-flex items-center gap-1 cursor-pointer"
                  title="Reset parameters"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                  <span className="hidden sm:inline">Reset</span>
                </button>

                {isExpanded && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="liquid-glass-pill px-3 py-1.5 rounded-full text-[12px] font-semibold text-slate-800 hover:bg-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-violet-600" />
                    <span>Swap</span>
                  </button>
                )}

                <motion.button
                  type="button"
                  onClick={handleDownload}
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  className="liquid-glass-pill px-3.5 py-1.5 rounded-full text-[12px] font-semibold text-slate-900 hover:bg-white/95 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {exportedFlag ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Saved</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5 text-violet-600" />
                      <span>{downloadLabel}</span>
                    </>
                  )}
                </motion.button>
              </div>
            </div>

            {/* Bottom-Left Compare Mode Selector (Split | Loupe | Side-by-Side) */}
            {activeTool !== 'color3d' && (
              <div className="absolute bottom-3 left-3.5 z-30 liquid-glass-pill rounded-full p-0.5 flex items-center gap-0.5 pointer-events-auto">
                {[
                  { id: 'split', label: 'Split', icon: MoveHorizontal },
                  { id: 'loupe', label: 'Loupe', icon: Search },
                  { id: 'side', label: 'Side by Side', icon: Columns2 },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setCompareView(m.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        compareView === m.id
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-3 h-3 text-violet-600" />
                      <span className="hidden sm:inline">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Bottom-Right Hold Space Hint */}
            <div className="pointer-events-none absolute bottom-3 right-3.5 z-30 hidden sm:flex items-center gap-1.5 liquid-glass-pill px-2.5 py-1 rounded-full text-[11px] font-medium text-slate-700">
              <Eye className="w-3 h-3 text-violet-600" />
              <span>Hold Space to peek original</span>
            </div>

            {/* Split-Curtain Divider Handle */}
            {compareView === 'split' && (
              <div
                onPointerDown={handleSplitPointerDown}
                style={{ left: `${effectiveSplit}%` }}
                className={`absolute inset-y-0 -translate-x-1/2 w-8 flex items-center justify-center cursor-ew-resize z-30 group ${
                  isDraggingSplit ? '' : 'transition-[left] duration-200 ease-out'
                }`}
              >
                <div className="w-[1.5px] h-full bg-white/90 shadow-[0_0_16px_rgba(255,255,255,0.9),0_0_8px_rgba(124,58,237,0.25)]" />
                <motion.div
                  animate={{ scale: isDraggingSplit ? 1.14 : 1 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                  className="absolute w-10 h-10 rounded-full liquid-glass-elevated flex items-center justify-center shadow-[0_8px_24px_rgba(15,23,42,0.18)] group-hover:scale-108 transition-transform"
                >
                  <MoveHorizontal className="w-4 h-4 text-slate-800" />
                </motion.div>
              </div>
            )}

            {/* Drag-and-Drop Overlay */}
            <AnimatePresence>
              {isDraggingFile && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-40 bg-violet-100/75 backdrop-blur-xl flex flex-col items-center justify-center border-2 border-dashed border-violet-400 rounded-[22px]"
                >
                  <div className="liquid-glass-elevated px-6 py-4 rounded-3xl flex items-center gap-3 text-slate-900 font-display font-bold text-lg">
                    <Upload className="w-5 h-5 text-violet-600" />
                    <span>Drop 1 photo or up to 5 batch photos</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        {/* Rich Context Controls Strip (Adaptive per Studio Tool, Non-Shifting) */}
        <div className="mt-4 flex flex-col items-center gap-2.5">
          <div className="min-h-[54px] flex items-center justify-center max-w-full">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTool}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                className="liquid-glass rounded-[28px] px-4 py-2.5 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5 max-w-full"
              >
                {/* 1. Tone & Clarity Controls */}
                {activeTool === 'adjust' && (
                  <div className="flex flex-col items-center gap-2.5">
                    <div className="flex flex-wrap items-center justify-center gap-1 bg-white/50 rounded-full p-0.5 border border-white/80">
                      {TONE_QUICK_LOOKS.map((look) => (
                        <button
                          key={look.id}
                          type="button"
                          onClick={() => setToneLook(look.id)}
                          className={`px-3 py-1 rounded-full text-[11.5px] font-semibold transition-all cursor-pointer ${
                            toneLook === look.id
                              ? 'bg-white text-slate-950 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {look.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setToneLook('custom');
                          setAutoLevels((v) => !v);
                        }}
                        className={`px-3 py-1 rounded-full text-[11.5px] font-semibold transition-all cursor-pointer ${
                          autoLevels && toneLook === 'custom'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Auto Balance
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 text-[11.5px] font-medium text-slate-700">
                      <label className="flex items-center gap-1.5">
                        <span>Contrast</span>
                        <input
                          type="range"
                          min="-40"
                          max="70"
                          value={contrast}
                          onChange={(e) => {
                            setToneLook('custom');
                            setIsSliderScrubbing(true);
                            setContrast(parseInt(e.target.value, 10));
                          }}
                          className="glass-slider w-20 sm:w-24"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span>Brightness</span>
                        <input
                          type="range"
                          min="-50"
                          max="50"
                          value={brightness}
                          onChange={(e) => {
                            setToneLook('custom');
                            setIsSliderScrubbing(true);
                            setBrightness(parseInt(e.target.value, 10));
                          }}
                          className="glass-slider w-20 sm:w-24"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span>Vibrance</span>
                        <input
                          type="range"
                          min="0"
                          max="2"
                          step="0.05"
                          value={saturation}
                          onChange={(e) => {
                            setToneLook('custom');
                            setIsSliderScrubbing(true);
                            setSaturation(parseFloat(e.target.value));
                          }}
                          className="glass-slider w-20 sm:w-24"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span>Sharp</span>
                        <input
                          type="range"
                          min="0"
                          max="1.5"
                          step="0.05"
                          value={sharpness}
                          onChange={(e) => {
                            setToneLook('custom');
                            setIsSliderScrubbing(true);
                            setSharpness(parseFloat(e.target.value));
                          }}
                          className="glass-slider w-20 sm:w-24"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span>Smooth</span>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={denoise}
                          onChange={(e) => {
                            setToneLook('custom');
                            setIsSliderScrubbing(true);
                            setDenoise(parseFloat(e.target.value));
                          }}
                          className="glass-slider w-16 sm:w-20"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {/* 2. Filters & Art Controls */}
                {activeTool === 'filters' && (
                  <>
                    <div className="flex flex-wrap items-center justify-center gap-1 bg-white/45 rounded-full p-0.5 border border-white/75">
                      {ART_FILTER_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setArtPreset(preset.id)}
                          className={`px-3 py-1 rounded-full text-[12px] font-medium transition-all cursor-pointer ${
                            artPreset === preset.id
                              ? 'bg-white text-slate-950 shadow-sm font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <label className="flex items-center gap-2 text-[11.5px] font-medium text-slate-700">
                      <span>Intensity</span>
                      <input
                        type="range"
                        min="0.4"
                        max="1.8"
                        step="0.05"
                        value={artStrength}
                        onChange={(e) => {
                          setIsSliderScrubbing(true);
                          setArtStrength(parseFloat(e.target.value));
                        }}
                        className="glass-slider w-24"
                      />
                    </label>
                  </>
                )}

                {/* 3. Warp & Deskew Controls */}
                {activeTool === 'transform' && (
                  <>
                    <div className="flex items-center gap-1 bg-white/55 rounded-full p-0.5 border border-white/80">
                      {[
                        { id: 'deskew', label: '4-Corner Deskew' },
                        { id: 'affine', label: 'Rotate, Zoom & Warp' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setTransformTab(tab.id)}
                          className={`px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                            transformTab === tab.id
                              ? 'bg-white text-slate-950 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {transformTab === 'deskew' ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setCorners(activePhoto?.defaultCorners || DOCUMENT_DEFAULT_CORNERS)
                          }
                          className="px-3.5 py-1 rounded-full bg-white text-[12px] font-semibold text-violet-700 border border-white shadow-sm cursor-pointer hover:bg-violet-50"
                        >
                          Auto Straighten
                        </button>
                        <button
                          type="button"
                          onClick={() => setRotate90Deg((d) => (d + 90) % 360)}
                          className="px-3 py-1 rounded-full bg-white/75 hover:bg-white text-[12px] font-medium text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCw className="w-3.5 h-3.5 text-slate-500" />
                          <span>Rotate {rotate90Deg ? `${rotate90Deg}°` : '90°'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCleanScan((v) => !v)}
                          className={`px-3.5 py-1 rounded-full text-[12px] font-semibold transition-all cursor-pointer ${
                            cleanScan
                              ? 'bg-slate-900 text-white shadow-sm'
                              : 'bg-white/65 text-slate-700 hover:bg-white'
                          }`}
                        >
                          Clean Ink &amp; Paper
                        </button>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-center justify-center gap-3 text-[11.5px] font-medium text-slate-700">
                        <label className="flex items-center gap-1.5">
                          <span>Angle {affineAngle}°</span>
                          <input
                            type="range"
                            min="-180"
                            max="180"
                            step="1"
                            value={affineAngle}
                            onChange={(e) => {
                              setIsSliderScrubbing(true);
                              setAffineAngle(parseInt(e.target.value, 10));
                            }}
                            className="glass-slider w-24"
                          />
                        </label>
                        <label className="flex items-center gap-1.5">
                          <span>Zoom {affineScale.toFixed(2)}×</span>
                          <input
                            type="range"
                            min="0.6"
                            max="1.8"
                            step="0.05"
                            value={affineScale}
                            onChange={(e) => {
                              setIsSliderScrubbing(true);
                              setAffineScale(parseFloat(e.target.value));
                            }}
                            className="glass-slider w-20"
                          />
                        </label>
                        <label className="flex items-center gap-1.5">
                          <span>Tilt</span>
                          <input
                            type="range"
                            min="-0.5"
                            max="0.5"
                            step="0.05"
                            value={affineShear}
                            onChange={(e) => {
                              setIsSliderScrubbing(true);
                              setAffineShear(parseFloat(e.target.value));
                            }}
                            className="glass-slider w-20"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setAffineFlip((v) => !v)}
                          className={`px-3 py-1 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                            affineFlip
                              ? 'bg-slate-900 text-white'
                              : 'bg-white/75 text-slate-700 hover:bg-white'
                          }`}
                        >
                          <FlipHorizontal2 className="w-3.5 h-3.5" />
                          <span>Mirror</span>
                        </button>
                      </div>
                    )}
                  </>
                )}

                {/* 4. Resize & Compress Controls */}
                {activeTool === 'compress' && (() => {
                  const origW = insights?.dimensions?.originalWidth || 1280;
                  const origH = insights?.dimensions?.originalHeight || 854;
                  const widthChoices = RESOLUTION_PRESET_WIDTHS.filter((w) => w < origW);

                  return (
                    <>
                      <div className="flex items-center gap-2">
                        <span className="text-[11.5px] font-medium text-slate-500">Size</span>
                        <input
                          type="range"
                          min="35"
                          max="92"
                          step="1"
                          value={optimizerQuality}
                          onChange={(e) => {
                            setIsSliderScrubbing(true);
                            setOptimizerQuality(parseInt(e.target.value, 10));
                          }}
                          aria-label="Optimization Quality"
                          className="glass-slider w-28 sm:w-36"
                        />
                        <span className="text-[11.5px] font-medium text-slate-800">Detail</span>
                      </div>

                      <div className="relative flex items-center">
                        <select
                          aria-label="Select Target Resolution"
                          value={resolutionPreset}
                          onChange={(e) => {
                            const val = e.target.value;
                            setResolutionPreset(val);
                            if (val === 'custom') {
                              const cw = Math.max(120, Math.round(origW * 0.5));
                              const ch = Math.max(120, Math.round(origH * 0.5));
                              setCustomWidthDraft(String(cw));
                              setCustomHeightDraft(String(ch));
                              setAppliedCustomRes({ width: cw, height: ch });
                            }
                          }}
                          className="appearance-none bg-white/85 hover:bg-white border border-white rounded-full pl-3.5 pr-8 py-1 text-[11.5px] font-semibold text-slate-800 shadow-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-violet-400/50"
                        >
                          <option value="original">
                            Original ({origW} × {origH})
                          </option>
                          {widthChoices.map((w) => {
                            const h = Math.max(32, Math.round((w / Math.max(1, origW)) * origH));
                            return (
                              <option key={w} value={String(w)}>
                                {w} × {h} px
                              </option>
                            );
                          })}
                          <option value="custom">Custom (W × H)…</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5" />
                      </div>

                      {resolutionPreset === 'custom' && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const w = Math.max(64, Math.min(2400, parseInt(customWidthDraft, 10) || origW));
                            const h = Math.max(64, Math.min(2400, parseInt(customHeightDraft, 10) || origH));
                            setCustomWidthDraft(String(w));
                            setCustomHeightDraft(String(h));
                            setAppliedCustomRes({ width: w, height: h });
                          }}
                          className="flex items-center gap-1 bg-white/75 border border-white rounded-full px-2 py-0.5"
                        >
                          <input
                            type="number"
                            min="64"
                            max="2400"
                            value={customWidthDraft}
                            onChange={(e) => setCustomWidthDraft(e.target.value)}
                            aria-label="Custom Width"
                            className="w-14 bg-transparent text-center text-[11.5px] font-semibold text-slate-900 focus:outline-none"
                          />
                          <span className="text-[11px] text-slate-400">×</span>
                          <input
                            type="number"
                            min="64"
                            max="2400"
                            value={customHeightDraft}
                            onChange={(e) => setCustomHeightDraft(e.target.value)}
                            aria-label="Custom Height"
                            className="w-14 bg-transparent text-center text-[11.5px] font-semibold text-slate-900 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-[11px] font-semibold cursor-pointer hover:bg-slate-800"
                          >
                            Apply
                          </button>
                        </form>
                      )}

                      <div className="flex items-center gap-1 bg-white/55 rounded-full p-0.5 border border-white/80">
                        {['webp', 'jpeg'].map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => setOptimizerFormat(fmt)}
                            className={`px-3 py-1 rounded-full text-[11.5px] font-semibold uppercase cursor-pointer ${
                              optimizerFormat === fmt
                                ? 'bg-white text-slate-950 shadow-sm'
                                : 'text-slate-600'
                            }`}
                          >
                            {fmt}
                          </button>
                        ))}
                      </div>

                      {fileSize?.compressedSizeLabel && (
                        <span className="px-3 py-1 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-[11.5px] font-semibold text-emerald-800 tabular-nums">
                          {fileSize.compressedSizeLabel}
                          {fileSize.savedPercent > 0 ? ` • ${fileSize.savedPercent}% Saved` : ''}
                        </span>
                      )}
                    </>
                  );
                })()}

                {/* 5. Color Mood Transfer Controls */}
                {activeTool === 'mood' && (
                  <MoodTransferPanel
                    moodPreset={moodPreset}
                    customMoodRef={customMoodRef}
                    moodIntensity={moodIntensity}
                    onSelectPreset={(id) => {
                      setCustomMoodRef(null);
                      setMoodPreset(id);
                    }}
                    onUploadReference={(refObj) => {
                      setCustomMoodRef(refObj);
                      onNotify?.(`Matched look from "${refObj.name}"`, 'sparkle');
                    }}
                    onChangeIntensity={(val) => {
                      setIsSliderScrubbing(true);
                      setMoodIntensity(val);
                    }}
                  />
                )}

                {/* 6. 3D Color Cloud Controls */}
                {activeTool === 'color3d' && (
                  <>
                    <div className="flex items-center gap-1 bg-white/45 rounded-full p-0.5 border border-white/75">
                      {[
                        { id: 'spectrum', label: 'Color Cloud' },
                        { id: 'spatial', label: 'Depth Relief' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setDepthViewMode(m.id)}
                          className={`px-3 py-1 rounded-full text-[12px] font-medium cursor-pointer ${
                            depthViewMode === m.id
                              ? 'bg-white text-slate-950 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center gap-2 text-[12px] font-medium text-slate-700">
                      <span>Spread</span>
                      <input
                        type="range"
                        min="0.1"
                        max="1.2"
                        step="0.05"
                        value={depthRelief}
                        onChange={(e) => setDepthRelief(parseFloat(e.target.value))}
                        className="glass-slider w-20"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setDepthZoom((z) => Math.max(0.65, +(z - 0.15).toFixed(2)))}
                      className="p-1.5 rounded-full hover:bg-white/70 text-slate-700 cursor-pointer"
                      aria-label="Zoom out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDepthZoom((z) => Math.min(1.65, +(z + 0.15).toFixed(2)))}
                      className="p-1.5 rounded-full hover:bg-white/70 text-slate-700 cursor-pointer"
                      aria-label="Zoom in"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDepthZoom(1.0);
                        setDepthResetSignal((n) => n + 1);
                      }}
                      className="p-1.5 rounded-full hover:bg-white/70 text-slate-700 cursor-pointer"
                      aria-label="Reset 3D view"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {activeTool === 'color3d' && pcaData?.dominantPaletteHex?.length > 0 && (
            <div className="liquid-glass rounded-full px-4 py-1.5 flex flex-wrap items-center justify-center gap-2">
              <span className="text-[11.5px] font-semibold text-slate-600">
                Extracted Palette
              </span>
              {pcaData.dominantPaletteHex.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => handleCopyHex(hex)}
                  className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full bg-white/80 hover:bg-white border border-white text-[11px] font-mono font-semibold text-slate-800 cursor-pointer shadow-xs"
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/10"
                    style={{ backgroundColor: hex }}
                  />
                  <span>{hex}</span>
                  {copiedHex === hex ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-2.5 h-2.5 text-slate-400" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 6-Station Floating Creative Dock */}
        <EffectDock activeTool={activeTool} onSelectTool={onSelectTool} />

        {/* Live 5-Stage Image Insights Strip */}
        <ImageInsightsStrip
          insights={insights}
          fileSize={fileSize}
          activeStages={activeStages}
          isLoading={isSyncing}
          onCopyColor={handleCopyHex}
        />

        {/* Collapsible 1-Click Action Chaining Recipes */}
        <RecipeStrip
          onRunRecipe={handleRunRecipe}
          onNotify={onNotify}
          isRunning={isRecipeRunning || isSyncing}
        />

        {/* Batch Processing Drawer (Multi-File Queue + .ZIP Archive) */}
        <BatchDrawer
          items={batchItems}
          activeItemId={activePhoto?.id}
          onSelectItem={(item) => {
            onSelectPhoto({
              id: item.id,
              title: item.name,
              subtitle: 'Batch Item',
              src: item.src,
              file: item.file,
            });
          }}
          onClose={() => setBatchItems([])}
          onNotify={onNotify}
        />
      </div>
    </section>
  );
}
