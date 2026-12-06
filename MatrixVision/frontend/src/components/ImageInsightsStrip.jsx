import React, { useState } from 'react';
import {
  Maximize,
  HardDrive,
  SlidersHorizontal,
  Palette,
  Check,
  Copy,
} from 'lucide-react';

/**
 * Clean fixed-height Image Insights Strip displaying live Read, Compress, and Analyze outputs
 * with zero layout shift.
 */
export default function ImageInsightsStrip({
  insights,
  fileSize,
  activeStages = [],
  isLoading = false,
  onCopyColor,
}) {
  const [copiedHex, setCopiedHex] = useState('');
  const [histChannel, setHistChannel] = useState('luma');

  const dims = insights?.dimensions;
  const origW = dims?.originalWidth || dims?.width;
  const origH = dims?.originalHeight || dims?.height;
  const outW = dims?.width || origW;
  const outH = dims?.height || origH;
  const isRescaled = Boolean(origW && outW && (outW !== origW || outH !== origH));
  const origFormat = (dims?.format || 'png').toUpperCase();

  const origSizeLabel = fileSize?.originalSizeLabel || insights?.fileSize?.originalSizeLabel || '—';
  const outSizeLabel = fileSize?.compressedSizeLabel || fileSize?.outputSizeLabel || origSizeLabel;
  const savedPct = typeof fileSize?.savedPercent === 'number' ? fileSize.savedPercent : 0;

  const contrastScore = insights?.contrastScore ?? null;
  const contrastLabel = insights?.contrastLabel || 'Analyzing';
  const edgeDensityPct = insights?.edgeDensityPct ?? null;
  const rawBins = insights?.histograms?.[histChannel] || insights?.histograms?.luma || [];
  const palette = insights?.dominantPalette || [];

  const handleCopy = async (hex) => {
    try {
      await navigator.clipboard?.writeText(hex);
    } catch {
      // Clipboard fallback ignored
    }
    setCopiedHex(hex);
    onCopyColor?.(hex);
    setTimeout(() => setCopiedHex(''), 1400);
  };

  return (
    <div
      id="insights"
      className="mt-4 liquid-glass-elevated specular-rim rounded-[26px] px-4 py-3.5 sm:px-5 transition-opacity duration-200"
    >
      {/* Top 5-Stage Pipeline Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-900/6">
        <span className="text-[11.5px] font-semibold tracking-tight text-slate-500 uppercase">
          Live Image Insights
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {['Read', 'Transform', 'Enhance', 'Compress', 'Analyze'].map((stage, idx) => {
            const active = activeStages.includes(stage);
            return (
              <React.Fragment key={stage}>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-violet-600/10 text-violet-800 border border-violet-500/25'
                      : 'bg-white/55 text-slate-400 border border-white/80'
                  }`}
                >
                  {stage}
                </span>
                {idx < 4 && <span className="text-[10px] text-slate-300">&rarr;</span>}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* 4 Fixed-Height Insight Cards (Zero Layout Shift) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* 1. Resolution & Format (Read Stage) */}
        <div className="rounded-2xl bg-white/75 border border-white/90 px-3.5 py-2.5 min-h-[76px] flex flex-col justify-between shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Maximize className="w-3.5 h-3.5 text-violet-600" />
              Resolution
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
              {origFormat}
            </span>
          </div>
          <div className="font-display text-[15.5px] font-bold tracking-tight text-slate-900 tabular-nums truncate">
            {isRescaled ? (
              <>
                <span className="text-slate-400 font-medium">
                  {origW}×{origH}
                </span>
                <span className="mx-1 text-slate-400">&rarr;</span>
                <span>
                  {outW}×{outH} px
                </span>
              </>
            ) : origW && origH ? (
              `${origW} × ${origH} px`
            ) : isLoading ? (
              'Reading...'
            ) : (
              '—'
            )}
          </div>
        </div>

        {/* 2. Size & Reduction (Read -> Compress) */}
        <div className="rounded-2xl bg-white/75 border border-white/90 px-3.5 py-2.5 min-h-[76px] flex flex-col justify-between shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-violet-600" />
              File Size
            </span>
            {savedPct > 0 ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 border border-emerald-500/20 text-[10.5px] font-bold tabular-nums">
                {savedPct}% Saved
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                Lossless Frame
              </span>
            )}
          </div>
          <div className="font-display text-[16px] font-bold tracking-tight text-slate-900 tabular-nums truncate">
            {fileSize?.compressedSizeLabel ? (
              <>
                <span className="text-slate-400 font-medium">{origSizeLabel}</span>
                <span className="mx-1.5 text-slate-400">&rarr;</span>
                <span>{outSizeLabel}</span>
              </>
            ) : (
              origSizeLabel
            )}
          </div>
        </div>

        {/* 3. Contrast & Edge Density + Interactive RGB/Luma Histogram (Analyze Stage) */}
        <div className="rounded-2xl bg-white/75 border border-white/90 px-3.5 py-2.5 min-h-[76px] flex flex-col justify-between shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-violet-600" />
              Contrast &amp; Edges
            </span>
            <div className="flex items-center gap-1">
              {[
                { id: 'luma', label: 'L', color: 'bg-violet-500' },
                { id: 'r', label: 'R', color: 'bg-rose-500' },
                { id: 'g', label: 'G', color: 'bg-emerald-500' },
                { id: 'b', label: 'B', color: 'bg-sky-500' },
              ].map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setHistChannel(ch.id)}
                  title={`Show ${ch.id.toUpperCase()} channel histogram`}
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold cursor-pointer transition-colors ${
                    histChannel === ch.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-end justify-between gap-3">
            <div className="font-display text-[15px] font-bold tracking-tight text-slate-900 tabular-nums">
              {contrastScore !== null ? (
                <>
                  <span>{contrastScore}/100</span>
                  <span className="mx-1.5 text-slate-300 font-normal">&bull;</span>
                  <span className="text-violet-700">{edgeDensityPct ?? 0}% Edges</span>
                </>
              ) : (
                contrastLabel
              )}
            </div>

            {/* Interactive 16-bar Channel Histogram Sparkline */}
            <div className="flex items-end gap-[1.5px] h-5 w-16 shrink-0" aria-hidden="true">
              {(rawBins.length > 0 ? rawBins.filter((_, i) => i % 2 === 0) : new Array(16).fill(0.25)).map(
                (val, i) => (
                  <div
                    key={i}
                    style={{ height: `${Math.max(18, Math.round(val * 100))}%` }}
                    className={`flex-1 rounded-t-sm transition-colors ${
                      histChannel === 'r'
                        ? 'bg-rose-500/65'
                        : histChannel === 'g'
                        ? 'bg-emerald-500/65'
                        : histChannel === 'b'
                        ? 'bg-sky-500/65'
                        : 'bg-violet-500/55'
                    }`}
                  />
                )
              )}
            </div>
          </div>
        </div>

        {/* 4. Dominant Color Swatches (Analyze Stage) */}
        <div className="rounded-2xl bg-white/75 border border-white/90 px-3.5 py-2.5 min-h-[76px] flex flex-col justify-between shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-violet-600" />
              Extracted Palette
            </span>
            <span className="text-[10.5px] text-slate-400">Click to copy</span>
          </div>

          <div className="flex items-center gap-1.5 pt-1">
            {palette.length > 0 ? (
              palette.slice(0, 5).map((swatch) => {
                const isCopied = copiedHex === swatch.hex;
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => handleCopy(swatch.hex)}
                    title={`${swatch.hex} (${swatch.sharePct}%) — Click to copy`}
                    className="group relative flex-1 h-7 rounded-lg border border-black/10 shadow-xs cursor-pointer transition-transform hover:-translate-y-0.5 flex items-center justify-center"
                    style={{ backgroundColor: swatch.hex }}
                  >
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity bg-white/92 backdrop-blur-md text-slate-900 px-1 py-0.5 rounded text-[9px] font-mono font-bold inline-flex items-center gap-0.5 shadow-sm">
                      {isCopied ? (
                        <Check className="w-2.5 h-2.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-2.5 h-2.5" />
                      )}
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="h-7 w-full rounded-lg bg-slate-100 animate-pulse" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
