import React from 'react';
import { motion } from 'framer-motion';
import { Sparkles, Maximize2, Minimize2, FolderPlus } from 'lucide-react';
import BrandMark from './BrandMark';

export default function Navbar({
  isExpanded,
  onToggleCanvas,
  onNavigate,
  onTriggerBatch,
  onOpen3DIntro,
  batchCount = 0,
}) {
  const navItems = [
    { label: 'Studio', href: '#explore' },
    { label: 'Insights', href: '#insights' },
  ];

  return (
    <header className="sticky top-0 z-50 h-[68px] w-full px-4 sm:px-8 flex items-center justify-center pointer-events-none">
      <div className="w-full max-w-6xl h-[54px] liquid-glass rounded-full px-3.5 sm:px-5 flex items-center justify-between pointer-events-auto transition-all duration-300">
        {/* Left: MatrixVision Wordmark */}
        <a
          href="#explore"
          onClick={(e) => onNavigate(e, '#explore')}
          className="flex items-center gap-2.5 group focus:outline-none"
        >
          <span className="transition-transform duration-300 group-hover:scale-105 shadow-[0_6px_16px_rgba(124,58,237,0.14)] rounded-[10px]">
            <BrandMark className="w-8 h-8" />
          </span>
          <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-slate-900">
            MatrixVision
          </span>
        </a>

        {/* Center: Clean Navigation */}
        <nav className="hidden md:flex items-center gap-1">
          {navItems.map((item) => (
            <a
              key={item.label}
              href={item.href}
              onClick={(e) => onNavigate(e, item.href)}
              className="px-4 py-1.5 rounded-full text-[13.5px] font-medium text-slate-600 hover:text-slate-950 hover:bg-white/60 transition-all duration-200"
            >
              {item.label}
            </a>
          ))}
          {onOpen3DIntro && (
            <button
              type="button"
              onClick={onOpen3DIntro}
              className="px-4 py-1.5 rounded-full text-[13.5px] font-medium text-indigo-600 hover:text-indigo-800 hover:bg-white/60 transition-all duration-200 cursor-pointer"
            >
              3D Intro
            </button>
          )}
        </nav>

        {/* Right: Batch Upload + Expand Focus Pill */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTriggerBatch}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-semibold text-slate-700 hover:text-slate-950 hover:bg-white/70 transition-colors cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 text-violet-600" />
            <span>{batchCount > 0 ? `Batch (${batchCount})` : 'Batch Process'}</span>
          </button>

          <motion.button
            type="button"
            onClick={onToggleCanvas}
            whileHover={{ scale: 1.03, y: -0.5 }}
            whileTap={{ scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 460, damping: 28 }}
            className="liquid-glass-pill px-4 py-1.5 rounded-full flex items-center gap-2 text-[13.5px] font-semibold text-slate-900 cursor-pointer hover:bg-white/85 transition-colors"
          >
            {isExpanded ? (
              <>
                <Minimize2 className="w-3.5 h-3.5 text-violet-600" />
                <span>Exit Focus</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                <span>Open Canvas</span>
                <Maximize2 className="w-3 h-3 text-slate-400 hidden sm:inline" />
              </>
            )}
          </motion.button>
        </div>
      </div>
    </header>
  );
}
