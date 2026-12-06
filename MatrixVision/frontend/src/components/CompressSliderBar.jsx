import React from 'react';
import { Palette, Sparkles } from 'lucide-react';

/**
 * Tactile compression & quality verification bar for Web Media Optimizer
 * and Smart Document shrink-for-upload controls.
 * Strictly consumer-friendly copy with zero math terminology.
 */
export default function CompressSliderBar({
  mode = 'optimizer',
  detailLevel,
  onChangeDetail,
  originalSizeLabel,
  optimizedSizeLabel,
  reductionPercent,
  visualFidelityScore,
  optimizePalette,
  onToggleOptimizePalette,
}) {
  const isDoc = mode === 'document';

  return (
    <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
      <span className="text-[12px] font-medium text-slate-500">
        {isDoc ? 'Shrink for Upload' : 'Ultra-Light'}
      </span>

      <input
        type="range"
        min={isDoc ? '6' : '2'}
        max="64"
        step="1"
        value={detailLevel}
        onChange={(e) => onChangeDetail(parseInt(e.target.value, 10))}
        aria-label={isDoc ? 'Shrink for Upload' : 'Target Quality and Compression'}
        className="glass-slider w-32 sm:w-44"
      />

      <span className="text-[12px] font-medium text-slate-800">
        {isDoc ? 'Crisp Print' : 'Studio HD'}
      </span>

      {originalSizeLabel && optimizedSizeLabel && (
        <span className="px-3 py-1 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-[12px] font-semibold text-emerald-700 whitespace-nowrap">
          {originalSizeLabel} &rarr; {optimizedSizeLabel} &bull; {Math.round(reductionPercent)}% Smaller
        </span>
      )}

      {!isDoc && typeof visualFidelityScore === 'number' && (
        <span className="px-3 py-1 rounded-full bg-violet-500/10 border border-violet-400/30 text-[12px] font-semibold text-violet-700 inline-flex items-center gap-1 whitespace-nowrap">
          <Sparkles className="w-3 h-3" />
          <span>Visual Fidelity {visualFidelityScore.toFixed(0)}%</span>
        </span>
      )}

      {!isDoc && typeof onToggleOptimizePalette === 'function' && (
        <button
          type="button"
          onClick={onToggleOptimizePalette}
          className={`px-3 py-1 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 border transition-all cursor-pointer ${
            optimizePalette
              ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
              : 'bg-white/75 text-slate-700 border-white/90 hover:bg-white'
          }`}
        >
          <Palette className="w-3.5 h-3.5" />
          <span>Optimize Color Palette</span>
        </button>
      )}
    </div>
  );
}
