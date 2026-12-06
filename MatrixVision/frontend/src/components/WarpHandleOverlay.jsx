import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Move } from 'lucide-react';

/**
 * Tactile cursor-driven handle overlay for Liquid Warp.
 * Dragging the glass puck sculpts tilt, stretch, and fluid bend interactively
 * while keeping all geometric representation hidden behind the scenes.
 */
export default function WarpHandleOverlay({
  handlePos,
  onChangeWarp,
  frameRef,
}) {
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);

  const updateFromPointer = (clientX, clientY) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = Math.max(0.12, Math.min(0.88, (clientX - rect.left) / Math.max(rect.width, 1)));
    const ny = Math.max(0.14, Math.min(0.86, (clientY - rect.top) / Math.max(rect.height, 1)));
    onChangeWarp({ x: nx, y: ny });
  };

  return (
    <div className="absolute inset-0 pointer-events-none z-20">
      {/* Subtle refractive radial halo centered at the tactile handle */}
      <div
        style={{
          left: `${handlePos.x * 100}%`,
          top: `${handlePos.y * 100}%`,
        }}
        className="absolute -translate-x-1/2 -translate-y-1/2 w-36 h-36 rounded-full bg-violet-300/15 blur-xl transition-opacity duration-200"
      />

      {/* Draggable Liquid Glass Warp Puck */}
      <motion.button
        type="button"
        aria-label="Drag to warp image"
        onPointerDown={(e) => {
          e.stopPropagation();
          draggingRef.current = true;
          setDragging(true);
          e.currentTarget.setPointerCapture?.(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          e.stopPropagation();
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          setDragging(false);
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        animate={{ scale: dragging ? 1.15 : 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 26 }}
        style={{
          left: `${handlePos.x * 100}%`,
          top: `${handlePos.y * 100}%`,
        }}
        className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-11 h-11 rounded-full liquid-glass-elevated flex items-center justify-center cursor-grab active:cursor-grabbing shadow-[0_8px_24px_rgba(124,58,237,0.25)] hover:scale-108"
      >
        <Move className="w-4 h-4 text-violet-700" />
      </motion.button>
    </div>
  );
}
