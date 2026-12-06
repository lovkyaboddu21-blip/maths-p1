import React, { useRef, useState } from 'react';

/**
 * 4-corner draggable glass pins for straightening tilted photos cleanly.
 */
export default function PerspectivePinsOverlay({
  corners,
  onChangeCorners,
  frameRef,
}) {
  const [activeIdx, setActiveIdx] = useState(null);
  const activeIdxRef = useRef(null);

  const updateCorner = (clientX, clientY) => {
    const idx = activeIdxRef.current;
    if (idx === null || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.99, (clientX - rect.left) / Math.max(rect.width, 1)));
    const ny = Math.max(0.01, Math.min(0.99, (clientY - rect.top) / Math.max(rect.height, 1)));

    onChangeCorners((prev) =>
      prev.map((pt, i) => (i === idx ? [Number(nx.toFixed(4)), Number(ny.toFixed(4))] : pt))
    );
  };

  return (
    <div className="absolute inset-0 pointer-events-none z-20">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
        <polygon
          points={corners.map(([x, y]) => `${x * 100},${y * 100}`).join(' ')}
          fill="rgba(139, 92, 246, 0.06)"
          stroke="rgba(255, 255, 255, 0.92)"
          strokeWidth="0.38"
          strokeDasharray={activeIdx !== null ? 'none' : '1.2 0.9'}
        />

        {activeIdx !== null && (
          <g stroke="rgba(255, 255, 255, 0.45)" strokeWidth="0.2">
            <line x1="33.33" y1="0" x2="33.33" y2="100" />
            <line x1="66.66" y1="0" x2="66.66" y2="100" />
            <line x1="0" y1="33.33" x2="100" y2="33.33" />
            <line x1="0" y1="66.66" x2="100" y2="66.66" />
          </g>
        )}
      </svg>

      {corners.map(([cx, cy], idx) => (
        <button
          key={idx}
          type="button"
          aria-label={`Corner pin ${idx + 1}`}
          onPointerDown={(e) => {
            e.stopPropagation();
            activeIdxRef.current = idx;
            setActiveIdx(idx);
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (activeIdxRef.current !== idx) return;
            e.stopPropagation();
            updateCorner(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            activeIdxRef.current = null;
            setActiveIdx(null);
            if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }}
          style={{
            left: `${Math.max(2, Math.min(98, cx * 100))}%`,
            top: `${Math.max(3, Math.min(97, cy * 100))}%`,
          }}
          className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center transition-transform cursor-grab active:cursor-grabbing ${
            activeIdx === idx ? 'scale-125' : 'hover:scale-110'
          }`}
        >
          <span className="w-5 h-5 rounded-full bg-white/95 backdrop-blur-md border-2 border-violet-500 shadow-[0_4px_14px_rgba(15,23,42,0.28)] flex items-center justify-center">
            <span className="w-1.5 h-1.5 rounded-full bg-violet-600" />
          </span>
        </button>
      ))}
    </div>
  );
}
