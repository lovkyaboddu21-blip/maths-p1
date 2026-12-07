import React from 'react';
import { Maximize, HardDrive, SlidersHorizontal } from 'lucide-react';

export default function ImageInsightsStrip({
  insights,
  fileSize,
  isLoading = false,
}) {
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

  return (
    <div
      id="insights"
      className="mt-4 liquid-glass-elevated specular-rim rounded-[26px] px-4 py-4 sm:px-5 transition-opacity duration-200 scroll-mt-24"
    >
      <div className="pb-2.5 mb-3 border-b border-slate-900/6 flex items-center justify-between">
        <span className="text-[11.5px] font-semibold tracking-tight text-slate-500 uppercase">
          Live Image Insights
        </span>
      </div>

      {/* 3 Core Single-Line Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
      </div>
    </div>
  );
}
