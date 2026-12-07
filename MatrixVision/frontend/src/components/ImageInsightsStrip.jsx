import React, { useState } from 'react';
import {
  Maximize,
  HardDrive,
  SlidersHorizontal,
  Palette,
  Check,
  Copy,
} from 'lucide-react';
import { STUDIO_TOOLS } from '../data/samples';

export default function ImageInsightsStrip({
  insights,
  fileSize,
  activeStages = [],
  activeTool = 'enhance',
  isLoading = false,
  onCopyColor,
}) {
  const [copiedHex, setCopiedHex] = useState('');

  const dims = insights?.dimensions;
  const origW = dims?.originalWidth || dims?.width;
  const origH = dims?.originalHeight || dims?.height;
  const outW = dims?.width || origW;
  const outH = dims?.height || origH;
  const isResized = Boolean(origW && outW && (outW !== origW || outH !== origH));
  const outFormat = (fileSize?.format || dims?.format || 'png').toUpperCase();

  const origSizeLabel = fileSize?.originalSizeLabel || insights?.fileSize?.originalSizeLabel || '—';
  const outSizeLabel = fileSize?.compressedSizeLabel || fileSize?.outputSizeLabel || origSizeLabel;
  const savedPct = typeof fileSize?.savedPercent === 'number' ? fileSize.savedPercent : 0;

  const contrastScore = insights?.contrastScore ?? null;
  const edgeDensityPct = insights?.edgeDensityPct ?? null;
  const palette = insights?.dominantPalette || [];
  const toolMeta = STUDIO_TOOLS.find((t) => t.id === activeTool) || STUDIO_TOOLS[0];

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
      className="mt-4 liquid-glass-elevated specular-rim rounded-[26px] px-4 py-4 sm:px-5 transition-opacity duration-200 scroll-mt-24"
    >
      {/* Top 5-Stage Pipeline Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3.5 border-b border-slate-900/6">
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

      {/* 4 Clean Single-Line Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* 1. Resolution */}
        <div className="rounded-2xl bg-white/80 border border-white px-3.5 py-3 min-h-[78px] flex flex-col justify-between shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Maximize className="w-3.5 h-3.5 text-violet-600" />
              Resolution
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
              {outFormat}
            </span>
          </div>
          <div className="font-display text-[16px] font-bold tracking-tight text-slate-900 tabular-nums whitespace-nowrap">
            {isResized ? (
              <>
                <span className="text-slate-400 font-medium">
                  {origW}×{origH}
                </span>
                <span className="mx-1.5 text-slate-400">&rarr;</span>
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

        {/* 2. File Size */}
        <div className="rounded-2xl bg-white/80 border border-white px-3.5 py-3 min-h-[78px] flex flex-col justify-between shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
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
                Output Weight
              </span>
            )}
          </div>
          <div className="font-display text-[16px] font-bold tracking-tight text-slate-900 tabular-nums whitespace-nowrap">
            {fileSize?.compressedSizeLabel && savedPct > 0 ? (
              <>
                <span className="text-slate-400 font-medium">{origSizeLabel}</span>
                <span className="mx-1.5 text-slate-400">&rarr;</span>
                <span>{outSizeLabel}</span>
              </>
            ) : (
              outSizeLabel
            )}
          </div>
        </div>

        {/* 3. Contrast & Edge Density */}
        <div className="rounded-2xl bg-white/80 border border-white px-3.5 py-3 min-h-[78px] flex flex-col justify-between shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-violet-600" />
              Contrast &amp; Edges
            </span>
          </div>
          <div className="font-display text-[15px] font-bold tracking-tight text-slate-900 tabular-nums whitespace-nowrap">
            {contrastScore !== null ? (
              <>
                <span>Contrast {contrastScore}/100</span>
                <span className="mx-1.5 text-slate-300 font-normal">&bull;</span>
                <span className="text-violet-700">{edgeDensityPct ?? 0}% Edges</span>
              </>
            ) : (
              '—'
            )}
          </div>
        </div>

        {/* 4. Dominant Colors */}
        <div className="rounded-2xl bg-white/80 border border-white px-3.5 py-3 min-h-[78px] flex flex-col justify-between shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-violet-600" />
              Dominant Colors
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
                    title={`${swatch.hex} — Click to copy`}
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

      {/* Clear Model, Process & Real-World Benefit Summary for Active Stage */}
      <div className="mt-3.5 pt-3 border-t border-slate-900/6 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[12px] text-slate-600">
        <div>
          <span className="font-semibold text-slate-900">Math Model: </span>
          <span>{toolMeta.modelName}</span>
        </div>
        <div>
          <span className="font-semibold text-slate-900">Process: </span>
          <span>{toolMeta.processSummary}</span>
        </div>
        <div>
          <span className="font-semibold text-slate-900">Benefit: </span>
          <span>{toolMeta.benefitSummary}</span>
        </div>
      </div>
    </div>
  );
}
