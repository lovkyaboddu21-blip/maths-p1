import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import JSZip from 'jszip';
import { Archive, X, Check, Loader2 } from 'lucide-react';

export default function BatchDrawer({
  items = [],
  activeItemId,
  onSelectItem,
  onClose,
  onNotify,
}) {
  const [zipping, setZipping] = useState(false);

  if (!items || items.length === 0) return null;

  const readyCount = items.filter((item) => item.status === 'done' && item.resultBase64).length;

  const handleDownloadAllZip = async () => {
    const readyItems = items.filter((item) => item.status === 'done' && item.resultBase64);
    if (readyItems.length === 0) return;

    setZipping(true);
    try {
      const zip = new JSZip();
      readyItems.forEach((item, idx) => {
        const base64Data = item.resultBase64.replace(/^data:image\/\w+;base64,/, '');
        const cleanName = (item.name || `photo-${idx + 1}`).replace(/\.[^.]+$/, '');
        zip.file(`${cleanName}-matrixvision.png`, base64Data, { base64: true });
      });

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `matrixvision-batch-${readyItems.length}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      onNotify?.(`Exported ${readyItems.length} optimized photos (.ZIP)`);
    } finally {
      setZipping(false);
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 10 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        className="mt-4 liquid-glass-elevated specular-rim rounded-[26px] p-3.5 sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-display font-bold text-slate-900">
              Batch Queue ({items.length}/5)
            </span>
            <span className="text-[12px] text-slate-500">
              Click any photo to inspect in split view
            </span>
          </div>

          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              disabled={readyCount === 0 || zipping}
              onClick={handleDownloadAllZip}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              className="liquid-glass-dark-pill text-white px-4 py-1.5 rounded-full inline-flex items-center gap-2 text-[12px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {zipping ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Archive className="w-3.5 h-3.5 text-violet-300" />
              )}
              <span>Download All (.ZIP)</span>
            </motion.button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-white/75 text-slate-500 hover:text-slate-900 cursor-pointer"
              aria-label="Close batch drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
          {items.map((item) => {
            const isSelected = item.id === activeItemId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectItem?.(item)}
                className={`text-left rounded-2xl p-2 transition-all cursor-pointer border ${
                  isSelected
                    ? 'bg-white/90 border-violet-400 shadow-sm'
                    : 'bg-white/55 border-white/80 hover:bg-white/80'
                }`}
              >
                <div className="relative aspect-[3/2] rounded-xl overflow-hidden bg-slate-100">
                  <img
                    src={item.resultBase64 || item.previewUrl}
                    alt={item.name}
                    className="w-full h-full object-cover"
                  />
                  {item.status === 'processing' && (
                    <div className="absolute inset-0 bg-white/50 backdrop-blur-xs flex items-center justify-center">
                      <Loader2 className="w-4 h-4 text-violet-600 animate-spin" />
                    </div>
                  )}
                  {item.status === 'done' && (
                    <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>

                <div className="mt-1.5 truncate text-[11.5px] font-semibold text-slate-800">
                  {item.name}
                </div>
                <div className="text-[11px] font-medium text-emerald-700 truncate">
                  {item.status === 'done'
                    ? `${item.savingsPercent}% smaller • ${item.optimizedSizeLabel}`
                    : item.status === 'error'
                    ? 'Failed'
                    : 'Processing...'}
                </div>
              </button>
            );
          })}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
