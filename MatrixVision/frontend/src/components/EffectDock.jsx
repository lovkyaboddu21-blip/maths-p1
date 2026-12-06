import React from 'react';
import { motion } from 'framer-motion';
import {
  SlidersHorizontal,
  Sparkles,
  Compass,
  Layers,
  Palette,
  Box,
} from 'lucide-react';
import { STUDIO_TOOLS } from '../data/samples';

const TOOL_ICONS = {
  adjust: SlidersHorizontal,
  filters: Sparkles,
  transform: Compass,
  compress: Layers,
  mood: Palette,
  color3d: Box,
};

export default function EffectDock({ activeTool, onSelectTool }) {
  return (
    <div className="mt-4 flex justify-center">
      <div className="liquid-glass-elevated rounded-full p-1.5 flex items-center gap-1 overflow-x-auto max-w-full">
        {STUDIO_TOOLS.map((tool) => {
          const Icon = TOOL_ICONS[tool.id];
          const isActive = activeTool === tool.id;

          return (
            <motion.button
              key={tool.id}
              type="button"
              onClick={() => onSelectTool(tool.id)}
              whileHover={{ y: -1.5 }}
              whileTap={{ scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              className={`relative px-3.5 sm:px-4.5 py-2.5 rounded-full flex items-center gap-2 text-[12.5px] sm:text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                isActive ? 'text-slate-950' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="studioToolDockActivePill"
                  transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-white/95 border border-white shadow-[inset_0_1px_1px_rgba(255,255,255,1),0_6px_18px_rgba(124,58,237,0.14)] -z-10"
                />
              )}
              <Icon
                className={`w-4 h-4 transition-colors ${
                  isActive ? 'text-violet-600' : 'text-slate-500'
                }`}
              />
              <span className="hidden md:inline">{tool.label}</span>
              <span className="md:hidden">{tool.shortLabel}</span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
