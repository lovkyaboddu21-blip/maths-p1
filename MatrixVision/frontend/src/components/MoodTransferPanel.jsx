import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import { Plus, Check } from 'lucide-react';
import { MOOD_PRESETS_META } from '../data/samples';

/**
 * Color Mood Transfer ("Match Look") Panel
 * Displays 4 editorial mood cards with rich color gradient previews,
 * a "+ Use Own Photo" custom reference upload pill, and a Mood Intensity slider.
 */
export default function MoodTransferPanel({
  moodPreset,
  customMoodRef,
  moodIntensity,
  onSelectPreset,
  onUploadReference,
  onChangeIntensity,
}) {
  const refInputRef = useRef(null);

  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      {/* 4 Editorial Mood Cards */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {MOOD_PRESETS_META.map((preset) => {
          const isActive = !customMoodRef && moodPreset === preset.id;
          return (
            <motion.button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset.id)}
              whileHover={{ y: -1.5, scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              className={`pl-1.5 pr-3 py-1.5 rounded-2xl inline-flex items-center gap-2 text-[12px] font-semibold transition-all cursor-pointer border ${
                isActive
                  ? 'bg-white text-slate-950 border-white shadow-[0_6px_18px_rgba(124,58,237,0.14)] ring-1 ring-violet-400/55'
                  : 'bg-white/60 text-slate-700 border-white/80 hover:bg-white/90'
              }`}
            >
              <span
                className="w-7 h-5 rounded-lg border border-black/10 shadow-inner flex items-center justify-center"
                style={{
                  background: `linear-gradient(135deg, ${preset.swatches[0]} 0%, ${preset.swatches[1]} 52%, ${preset.swatches[2]} 100%)`,
                }}
              >
                {isActive && <Check className="w-3 h-3 text-white drop-shadow" />}
              </span>
              <span>{preset.label}</span>
            </motion.button>
          );
        })}

        {/* + Use Own Photo Custom Reference Upload */}
        <input
          ref={refInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onUploadReference({
                name: file.name.replace(/\.[^.]+$/, '').slice(0, 16) || 'Reference',
                file,
                src: URL.createObjectURL(file),
              });
            }
            e.target.value = '';
          }}
          className="hidden"
        />

        <motion.button
          type="button"
          onClick={() => refInputRef.current?.click()}
          whileHover={{ y: -1.5, scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          className={`px-3 py-1.5 rounded-2xl text-[12px] font-semibold inline-flex items-center gap-1.5 border cursor-pointer transition-all ${
            customMoodRef
              ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
              : 'bg-white/75 text-violet-700 border-white/90 hover:bg-white'
          }`}
        >
          {customMoodRef?.src ? (
            <img
              src={customMoodRef.src}
              alt={customMoodRef.name}
              className="w-4 h-4 rounded object-cover border border-white/60"
            />
          ) : (
            <Plus className="w-3.5 h-3.5" />
          )}
          <span>{customMoodRef ? customMoodRef.name : 'Use Own Photo'}</span>
        </motion.button>
      </div>

      {/* Mood Intensity Slider (0% to 100%) */}
      <label className="flex items-center gap-2.5 text-[12px] font-medium text-slate-700 pl-1">
        <span>Mood Intensity</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.02"
          value={moodIntensity}
          onChange={(e) => onChangeIntensity(parseFloat(e.target.value))}
          aria-label="Mood Intensity"
          className="glass-slider w-24 sm:w-28"
        />
        <span className="text-[11.5px] font-semibold text-violet-700 w-9 text-right">
          {Math.round(moodIntensity * 100)}%
        </span>
      </label>
    </div>
  );
}
