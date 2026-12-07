import React from 'react';
import { motion } from 'framer-motion';
import { Sparkles, Maximize2, Minimize2 } from 'lucide-react';
import BrandMark from './BrandMark';

export default function Navbar({
  isExpanded,
  onToggleCanvas,
}) {
  return (
    <header className="sticky top-0 z-50 h-[68px] w-full px-4 sm:px-8 flex items-center justify-center pointer-events-none">
      <div className="w-full max-w-6xl h-[54px] liquid-glass rounded-full px-3.5 sm:px-5 flex items-center justify-between pointer-events-auto transition-all duration-300">
        {/* Left: MatrixVision Wordmark */}
        <div className="flex items-center gap-2.5">
          <span className="shadow-[0_6px_16px_rgba(124,58,237,0.14)] rounded-[10px]">
            <BrandMark className="w-8 h-8" />
          </span>
          <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-slate-900">
            MatrixVision
          </span>
        </div>

        {/* Right: Expand Focus Pill */}
        <motion.button
          type="button"
          onClick={onToggleCanvas}
          whileHover={{ scale: 1.03, y: -0.5 }}
          whileTap={{ scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 460, damping: 28 }}
          className="liquid-glass-pill px-4 py-1.5 rounded-full flex items-center gap-2 text-[13px] font-semibold text-slate-900 cursor-pointer hover:bg-white/85 transition-colors"
        >
          {isExpanded ? (
            <>
              <Minimize2 className="w-3.5 h-3.5 text-violet-600" />
              <span className="hidden sm:inline">Exit Focus</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5 text-violet-600" />
              <span className="hidden sm:inline">Open Canvas</span>
              <Maximize2 className="w-3 h-3 text-slate-400" />
            </>
          )}
        </motion.button>
      </div>
    </header>
  );
}
