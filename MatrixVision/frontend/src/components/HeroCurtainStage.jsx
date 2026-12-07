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
  FlipHorizontal2,
} from 'lucide-react';
import {
  SAMPLE_PHOTOS,
  STUDIO_TOOLS,
  ENHANCE_PRESETS,
  RESOLUTION_PRESET_WIDTHS,
  FULL_FRAME_CORNERS,
  DOCUMENT_DEFAULT_CORNERS,
} from '../data/samples';
import {
  transformImageRequest,
  enhanceImageRequest,
  compressImageRequest,
  executePipelineRequest,
} from '../api/visionApi';
import EffectDock from './EffectDock';
import PerspectivePinsOverlay from './PerspectivePinsOverlay';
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
}) {
  const fileInputRef = useRef(null);
  const frameRef = useRef(null);
  const isDraggingSplitRef = useRef(false);
  const lastValidPhotoRef = useRef(activePhoto);

  const inFlightRef = useRef(false);
  const pendingTaskRef = useRef(null);
  const abortControllerRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const shimmerTimerRef = useRef(null);

  const [splitPercent, setSplitPercent] = useState(50);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [processedBase64, setProcessedBase64] = useState('');
  const [outputFormat, setOutputFormat] = useState('jpeg');
  const [isSyncing, setIsSyncing] = useState(false);
  const [shimmerPulse, setShimmerPulse] = useState(false);
  const [isSliderScrubbing, setIsSliderScrubbing] = useState(false);
  const [exportedFlag, setExportedFlag] = useState(false);
  const [isPeekingOriginal, setIsPeekingOriginal] = useState(false);

  // Live Stage Insights
  const [insights, setInsights] = useState(null);
  const [fileSize, setFileSize] = useState(null);
  const [activeStages, setActiveStages] = useState(['Read', 'Enhance', 'Analyze']);

  // Tool 1: Enhance & Edges
  const [enhancePreset, setEnhancePreset] = useState('sharpen');
  const [enhanceStrength, setEnhanceStrength] = useState(1.0);

  // Tool 2: Perspective & Transform
  const [transformTab, setTransformTab] = useState('deskew');
  const [corners, setCorners] = useState(
    activePhoto?.defaultCorners || FULL_FRAME_CORNERS
  );
  const [cleanScan, setCleanScan] = useState(true);
  const [rotate90Deg, setRotate90Deg] = useState(0);
  const [affineAngle, setAffineAngle] = useState(0);
  const [affineFlip, setAffineFlip] = useState(false);

  // Tool 3: Resize & Compress
  const [optimizerQuality, setOptimizerQuality] = useState(74);
  const [optimizerFormat, setOptimizerFormat] = useState('webp');
  const [resolutionPreset, setResolutionPreset] = useState('original');
  const [customWidthDraft, setCustomWidthDraft] = useState('800');
  const [customHeightDraft, setCustomHeightDraft] = useState('600');
  const [appliedCustomRes, setAppliedCustomRes] = useState({ width: 800, height: 600 });

  const {
    canUndo,
    canRedo,
    pushState,
    attachImageToLatest,
    undo: popUndo,
    redo: popRedo,
    finishRestore,
  } = useEditHistory();

  useEffect(() => {
    setCorners(activePhoto?.defaultCorners || FULL_FRAME_CORNERS);
    setRotate90Deg(0);
    setResolutionPreset('original');
    if (activePhoto?.id === 'document-scan') {
      setTransformTab('deskew');
    }
  }, [activePhoto]);

  useEffect(() => {
    if (activeTool === 'transform') {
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
      if (p.enhancePreset) setEnhancePreset(p.enhancePreset);
      if (typeof p.enhanceStrength === 'number') setEnhanceStrength(p.enhanceStrength);
      if (p.corners) setCorners(p.corners);
      if (typeof p.affineAngle === 'number') setAffineAngle(p.affineAngle);
      if (typeof p.optimizerQuality === 'number') setOptimizerQuality(p.optimizerQuality);
      if (p.resolutionPreset) setResolutionPreset(p.resolutionPreset);
      if (entry.imageBase64) setProcessedBase64(entry.imageBase64);
      setTimeout(() => finishRestore(), 60);
    },
    [activeTool, onSelectTool, finishRestore]
  );

  const handleUndo = useCallback(() => {
    const entry = popUndo();
    if (!entry) return;
    applyHistoryEntry(entry);
    onNotify?.('Undid last change', 'sparkle');
  }, [popUndo, applyHistoryEntry, onNotify]);

  const handleRedo = useCallback(() => {
    const entry = popRedo();
    if (!entry) return;
    applyHistoryEntry(entry);
    onNotify?.('Redid change', 'sparkle');
  }, [popRedo, applyHistoryEntry, onNotify]);

  const handleReset = useCallback(() => {
    setEnhancePreset('sharpen');
    setEnhanceStrength(1.0);
    setCorners(activePhoto?.defaultCorners || FULL_FRAME_CORNERS);
    setCleanScan(true);
    setRotate90Deg(0);
    setAffineAngle(0);
    setAffineFlip(false);
    setOptimizerQuality(74);
    setOptimizerFormat('webp');
    setResolutionPreset('original');
    setSplitPercent(activeTool === 'transform' ? 22 : 50);
    onNotify?.('Reset to default settings', 'sparkle');
  }, [activePhoto, activeTool, onNotify]);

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
    (res, fallbackFormat = 'jpeg') => {
      const resolvedFormat = res?.format || fallbackFormat;
      if (res?.imageBase64) {
        setProcessedBase64(res.imageBase64);
        setOutputFormat(resolvedFormat);
        attachImageToLatest(res.imageBase64);
      }
      if (res?.insights) setInsights(res.insights);
      if (res?.fileSize) setFileSize({ ...res.fileSize, format: resolvedFormat });
      if (res?.stagesExecuted) setActiveStages(res.stagesExecuted);
    },
    [attachImageToLatest]
  );

  // Execute active Linear Algebra operation
  useEffect(() => {
    const source = activePhoto?.file || activePhoto?.src;
    if (!source) return;

    pushState({
      effect: activeTool,
      params: {
        photoId: activePhoto?.id,
        enhancePreset,
        enhanceStrength,
        transformTab,
        corners,
        cleanScan,
        rotate90Deg,
        affineAngle,
        affineFlip,
        optimizerQuality,
        optimizerFormat,
        resolutionPreset,
        appliedCustomRes,
      },
    });

    const delayMs = isSliderScrubbing ? 150 : 0;
    clearTimeout(debounceTimerRef.current);

    debounceTimerRef.current = setTimeout(() => {
      if (activeTool === 'enhance') {
        runBackendTask(async (signal) => {
          const res = await enhanceImageRequest(
            source,
            {
              mode: enhancePreset,
              strength: enhanceStrength,
              normalizeContrast: enhancePreset === 'sharpen',
            },
            signal
          );
          syncInsightsResponse(res);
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
              },
              signal
            );
            syncInsightsResponse(res);
          });
        } else {
          runBackendTask(async (signal) => {
            const res = await transformImageRequest(
              source,
              {
                angleDeg: affineAngle,
                scale: 1,
                flipX: affineFlip,
              },
              signal
            );
            syncInsightsResponse(res);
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
      }
    }, delayMs);

    return () => clearTimeout(debounceTimerRef.current);
  }, [
    activePhoto,
    activeTool,
    enhancePreset,
    enhanceStrength,
    transformTab,
    corners,
    cleanScan,
    rotate90Deg,
    affineAngle,
    affineFlip,
    optimizerQuality,
    optimizerFormat,
    resolutionPreset,
    appliedCustomRes,
    isSliderScrubbing,
    runBackendTask,
    pushState,
    syncInsightsResponse,
  ]);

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
    }
  };

  const handleStagePointerUp = (e) => {
    isDraggingSplitRef.current = false;
    setIsDraggingSplit(false);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const validateAndLoadFile = (file) => {
    if (!file) return;
    if (file.size === 0) {
      onNotify?.('Selected file is empty. Please choose a valid image.', 'error');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      onNotify?.('File exceeds the 15 MB upload limit.', 'error');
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
    onNotify?.(`Loaded "${file.name}"`, 'check');
  };

  const handleFileDrop = (e) => {
    e.preventDefault();
    setIsDraggingFile(false);
    validateAndLoadFile(e.dataTransfer?.files?.[0]);
  };

  const handleFileChange = (e) => {
    validateAndLoadFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleDownload = () => {
    const dataUrl = processedBase64 || activePhoto.src;
    const ext = outputFormat === 'jpeg' ? 'jpg' : outputFormat || 'png';
    const link = document.createElement('a');
    link.download = `matrixvision-${activePhoto.id}-${activeTool}.${ext}`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setExportedFlag(true);
    onNotify?.(`Downloaded ${ext.toUpperCase()} image`, 'check');
    setTimeout(() => setExportedFlag(false), 1800);
  };

  const activeMeta = STUDIO_TOOLS.find((t) => t.id === activeTool) || STUDIO_TOOLS[0];
  const effectiveSplit = isPeekingOriginal ? 100 : splitPercent;
  const downloadLabel = `Download ${(outputFormat === 'jpeg' ? 'jpg' : outputFormat || 'png').toUpperCase()}`;

  return (
    <section
      id="explore"
      ref={stageContainerRef}
      className={`relative pt-8 sm:pt-10 pb-14 px-4 sm:px-8 transition-all duration-500 ${
        isExpanded ? 'pt-4 pb-10' : ''
      }`}
    >
      {/* Subtle Ambient Lighting */}
      <div className="pointer-events-none absolute inset-x-0 -top-12 h-[620px] overflow-hidden -z-10">
        <div
          className="ambient-orb-1 absolute left-1/2 -translate-x-[68%] top-8 w-[520px] h-[520px] rounded-full opacity-75 blur-[95px]"
          style={{
            background:
              'radial-gradient(circle, rgba(221,214,254,0.82) 0%, rgba(237,233,254,0.42) 55%, rgba(250,249,246,0) 80%)',
          }}
        />
        <div
          className="ambient-orb-2 absolute left-1/2 -translate-x-[15%] top-20 w-[460px] h-[460px] rounded-full opacity-70 blur-[90px]"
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
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className="max-w-4xl mx-auto text-center mb-6 sm:mb-7"
          >
            <h1 className="font-display text-[34px] sm:text-[48px] lg:text-[54px] font-extrabold tracking-[-0.03em] leading-[1.06] text-[#0F172A]">
              MatrixVision Studio
            </h1>

            <p className="mt-2.5 max-w-2xl mx-auto text-[15px] sm:text-[16.5px] text-slate-600 leading-relaxed font-normal">
              {activeMeta.tagline}
            </p>

            {/* Upload Button & Sample Switcher */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileChange}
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

              <div className="relative flex items-center">
                <select
                  aria-label="Choose Sample Photo"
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

      {/* Main Before/After Canvas + Clean Process Dock + Insights */}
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
              maxHeight: isExpanded ? '72vh' : '540px',
            }}
            className="relative w-full mx-auto rounded-[22px] overflow-hidden bg-[#F5F3EE] select-none touch-none shadow-[inset_0_1px_2px_rgba(15,23,42,0.06)]"
          >
            {/* Original Layer */}
            <img
              src={activePhoto.src}
              alt={activePhoto.title}
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            />

            {/* Processed Output Layer */}
            <div
              className={`absolute inset-0 w-full h-full ${
                isDraggingSplit ? '' : 'transition-[clip-path,opacity] duration-200 ease-out'
              }`}
              style={{
                clipPath: `inset(0 0 0 ${effectiveSplit}%)`,
                opacity: isPeekingOriginal ? 0 : 1,
              }}
            >
              {processedBase64 ? (
                <img
                  src={processedBase64}
                  alt={activeMeta.label}
                  draggable={false}
                  className="w-full h-full object-cover pointer-events-none"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-violet-50 via-[#FAF9F6] to-violet-100/70" />
              )}
            </div>

            {/* 4-Corner Straighten Pins */}
            {activeTool === 'transform' && transformTab === 'deskew' && !isPeekingOriginal && (
              <PerspectivePinsOverlay
                corners={corners}
                onChangeCorners={setCorners}
                frameRef={frameRef}
              />
            )}

            {/* Top Frame Pill Bar */}
            <div className="absolute top-3.5 inset-x-3.5 flex flex-wrap items-center justify-between gap-2 pointer-events-none z-30">
              <div className="flex items-center gap-2">
                {effectiveSplit > 8 && (
                  <span className="liquid-glass-pill px-3 py-1 rounded-full text-[11.5px] font-semibold text-slate-800 tracking-tight">
                    {isPeekingOriginal ? 'Original (Space)' : 'Original'}
                  </span>
                )}
                {effectiveSplit < 92 && !isPeekingOriginal && (
                  <span className="liquid-glass-pill px-3 py-1 rounded-full text-[11.5px] font-semibold text-violet-700 tracking-tight inline-flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3" />
                    <span>{activeMeta.label}</span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full transition-opacity ${
                        isSyncing ? 'bg-violet-500 animate-ping opacity-100' : 'opacity-0'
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
                  title="Reset current tool"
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

            <div className="pointer-events-none absolute bottom-3 right-3.5 z-30 hidden sm:flex items-center gap-1.5 liquid-glass-pill px-2.5 py-1 rounded-full text-[11px] font-medium text-slate-700">
              <Eye className="w-3 h-3 text-violet-600" />
              <span>Hold Space to peek original</span>
            </div>

            {/* Split-Curtain Divider Handle */}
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
                    <span>Drop photo to process</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        {/* Clean Single-Row Active Tool Controls */}
        <div className="mt-4 flex justify-center min-h-[48px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTool}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              className="liquid-glass rounded-full px-4 py-2 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 max-w-full"
            >
              {activeTool === 'enhance' && (
                <>
                  <div className="flex flex-wrap items-center justify-center gap-1 bg-white/50 rounded-full p-0.5 border border-white/80">
                    {ENHANCE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setEnhancePreset(preset.id)}
                        className={`px-3 py-1 rounded-full text-[12px] font-medium transition-all cursor-pointer ${
                          enhancePreset === preset.id
                            ? 'bg-white text-slate-950 shadow-sm font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-[12px] font-medium text-slate-700 pl-1">
                    <span>Strength</span>
                    <input
                      type="range"
                      min="0.4"
                      max="1.8"
                      step="0.05"
                      value={enhanceStrength}
                      onChange={(e) => {
                        setIsSliderScrubbing(true);
                        setEnhanceStrength(parseFloat(e.target.value));
                      }}
                      className="glass-slider w-24 sm:w-28"
                    />
                  </label>
                </>
              )}

              {activeTool === 'transform' && (
                <>
                  <div className="flex items-center gap-1 bg-white/55 rounded-full p-0.5 border border-white/80">
                    {[
                      { id: 'deskew', label: '4-Corner Straighten' },
                      { id: 'affine', label: 'Rotate & Mirror' },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setTransformTab(tab.id)}
                        className={`px-3 py-1 rounded-full text-[12px] font-semibold cursor-pointer ${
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
                        Clean Scan
                      </button>
                    </>
                  ) : (
                    <>
                      <label className="flex items-center gap-2 text-[12px] font-medium text-slate-700">
                        <span>Angle {affineAngle}°</span>
                        <input
                          type="range"
                          min="-45"
                          max="45"
                          step="1"
                          value={affineAngle}
                          onChange={(e) => {
                            setIsSliderScrubbing(true);
                            setAffineAngle(parseInt(e.target.value, 10));
                          }}
                          className="glass-slider w-28 sm:w-36"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setAffineFlip((v) => !v)}
                        className={`px-3 py-1 rounded-full text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                          affineFlip
                            ? 'bg-slate-900 text-white'
                            : 'bg-white/75 text-slate-700 hover:bg-white'
                        }`}
                      >
                        <FlipHorizontal2 className="w-3.5 h-3.5" />
                        <span>Mirror</span>
                      </button>
                    </>
                  )}
                </>
              )}

              {activeTool === 'compress' && (() => {
                const origW = insights?.dimensions?.originalWidth || 1280;
                const origH = insights?.dimensions?.originalHeight || 854;
                const widthChoices = RESOLUTION_PRESET_WIDTHS.filter((w) => w < origW);

                return (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="text-[12px] font-medium text-slate-500">Smaller</span>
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
                        aria-label="Compression Quality"
                        className="glass-slider w-28 sm:w-36"
                      />
                      <span className="text-[12px] font-medium text-slate-800">Sharper</span>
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
                        className="appearance-none bg-white/85 hover:bg-white border border-white rounded-full pl-3.5 pr-8 py-1 text-[12px] font-semibold text-slate-800 shadow-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-violet-400/50"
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
                          className="w-14 bg-transparent text-center text-[12px] font-semibold text-slate-900 focus:outline-none"
                        />
                        <span className="text-[11px] text-slate-400">×</span>
                        <input
                          type="number"
                          min="64"
                          max="2400"
                          value={customHeightDraft}
                          onChange={(e) => setCustomHeightDraft(e.target.value)}
                          aria-label="Custom Height"
                          className="w-14 bg-transparent text-center text-[12px] font-semibold text-slate-900 focus:outline-none"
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
                      <span className="px-3 py-1 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-[12px] font-semibold text-emerald-800 tabular-nums">
                        {fileSize.compressedSizeLabel}
                        {fileSize.savedPercent > 0 ? ` • ${fileSize.savedPercent}% Saved` : ''}
                      </span>
                    )}
                  </>
                );
              })()}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Clean 3-Tool Dock */}
        <EffectDock activeTool={activeTool} onSelectTool={onSelectTool} />

        {/* Single Unified Insights + Model & Benefit Panel */}
        <ImageInsightsStrip
          insights={insights}
          fileSize={fileSize}
          activeStages={activeStages}
          activeTool={activeTool}
          isLoading={isSyncing}
          onCopyColor={(hex) => onNotify?.(`Copied ${hex}`, 'check')}
        />
      </div>
    </section>
  );
}
