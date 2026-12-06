import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Sparkles, AlertCircle } from 'lucide-react';

export default function ToastPill({ toasts = [] }) {
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2 pointer-events-none max-w-[92vw]">
      <AnimatePresence>
        {toasts.map((toast) => {
          const isError = toast.kind === 'error';
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              className={`specular-rim px-4 py-2.5 rounded-full flex items-center gap-2 text-[12.5px] font-semibold shadow-[0_16px_36px_rgba(15,23,42,0.14)] ${
                isError
                  ? 'bg-rose-50/95 backdrop-blur-2xl border border-rose-200 text-rose-900'
                  : 'liquid-glass-elevated text-slate-900'
              }`}
            >
              {isError ? (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              ) : toast.kind === 'sparkle' ? (
                <Sparkles className="w-3.5 h-3.5 text-violet-600 shrink-0" />
              ) : (
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              )}
              <span className="leading-snug">{toast.message}</span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
