import React, { useRef, useState, useEffect, useCallback } from 'react';

/**
 * Interactive brush overlay for painting over watermarks, dates, or unwanted marks.
 * Maps pointer coordinates accurately across contained/covered framing into [0..1] image coords
 * and attaches global pointerup/blur safety listeners so strokes never get stuck.
 */
export default function WatermarkBrushOverlay({
  brushSizePx = 36,
  frameRef,
  imgWidth = 1280,
  imgHeight = 854,
  onCommitStroke,
}) {
  const canvasRef = useRef(null);
  const currentPtsRef = useRef([]);
  const isDrawingRef = useRef(false);
  const onCommitRef = useRef(onCommitStroke);
  onCommitRef.current = onCommitStroke;

  const [cursorPos, setCursorPos] = useState(null);

  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    const frame = frameRef?.current;
    if (!canvas || !frame) return;
    const rect = frame.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }, [frameRef]);

  useEffect(() => {
    syncCanvasSize();
    window.addEventListener('resize', syncCanvasSize);
    const frame = frameRef?.current;
    const ro = frame && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCanvasSize) : null;
    if (ro && frame) ro.observe(frame);
    return () => {
      window.removeEventListener('resize', syncCanvasSize);
      ro?.disconnect();
    };
  }, [syncCanvasSize, frameRef, imgWidth, imgHeight]);

  const toImageCoords = (clientX, clientY) => {
    const frame = frameRef?.current;
    if (!frame) return null;
    const rect = frame.getBoundingClientRect();
    const boxW = Math.max(1, rect.width);
    const boxH = Math.max(1, rect.height);
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    const scale = Math.min(boxW / Math.max(1, imgWidth), boxH / Math.max(1, imgHeight));
    const dispW = imgWidth * scale;
    const dispH = imgHeight * scale;
    const offX = (boxW - dispW) * 0.5;
    const offY = (boxH - dispH) * 0.5;

    const nx = Math.max(0, Math.min(1, (px - offX) / Math.max(1, dispW)));
    const ny = Math.max(0, Math.min(1, (py - offY) / Math.max(1, dispH)));
    const radiusNorm = (brushSizePx * 0.5) / Math.max(1, dispW);

    return { px, py, nx, ny, radiusNorm };
  };

  const redrawActivePreview = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const pts = currentPtsRef.current;
    if (pts.length === 0) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(124, 58, 237, 0.45)';
    ctx.fillStyle = 'rgba(124, 58, 237, 0.45)';
    ctx.lineWidth = brushSizePx;

    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].px, pts[0].py, brushSizePx * 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(pts[0].px, pts[0].py);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].px, pts[i].py);
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  const finishStroke = useCallback((e) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    window.removeEventListener('pointerup', finishStroke);
    window.removeEventListener('pointercancel', finishStroke);
    window.removeEventListener('blur', finishStroke);

    const canvas = canvasRef.current;
    if (canvas && e?.pointerId !== undefined && canvas.hasPointerCapture?.(e.pointerId)) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore released capture errors
      }
    }

    const pts = currentPtsRef.current;
    currentPtsRef.current = [];
    if (canvas) {
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    }

    if (pts.length > 0) {
      const radiusNorm = pts[0].radiusNorm;
      onCommitRef.current?.({
        points: pts.map((p) => [Number(p.nx.toFixed(4)), Number(p.ny.toFixed(4))]),
        radius: Number(radiusNorm.toFixed(5)),
      });
    }
  }, []);

  useEffect(() => {
    return () => {
      window.removeEventListener('pointerup', finishStroke);
      window.removeEventListener('pointercancel', finishStroke);
      window.removeEventListener('blur', finishStroke);
    };
  }, [finishStroke]);

  const handlePointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    syncCanvasSize();
    const mapped = toImageCoords(e.clientX, e.clientY);
    if (!mapped) return;

    isDrawingRef.current = true;
    currentPtsRef.current = [mapped];
    setCursorPos({ x: mapped.px, y: mapped.py });

    window.addEventListener('pointerup', finishStroke);
    window.addEventListener('pointercancel', finishStroke);
    window.addEventListener('blur', finishStroke);

    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Safe fallback handled by global window pointerup listener
    }
    redrawActivePreview();
  };

  const handlePointerMove = (e) => {
    const mapped = toImageCoords(e.clientX, e.clientY);
    if (!mapped) return;
    setCursorPos({ x: mapped.px, y: mapped.py });

    if (!isDrawingRef.current) return;
    e.stopPropagation();
    const last = currentPtsRef.current[currentPtsRef.current.length - 1];
    if (!last || Math.hypot(mapped.px - last.px, mapped.py - last.py) >= 2.5) {
      currentPtsRef.current.push(mapped);
      redrawActivePreview();
    }
  };

  return (
    <div className="absolute inset-0 z-20 pointer-events-none">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        onPointerLeave={() => {
          if (!isDrawingRef.current) setCursorPos(null);
        }}
        className="w-full h-full pointer-events-auto cursor-none touch-none"
      />
      {cursorPos && (
        <div
          style={{
            left: cursorPos.x,
            top: cursorPos.y,
            width: brushSizePx,
            height: brushSizePx,
          }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(124,58,237,0.85),0_2px_8px_rgba(0,0,0,0.22)] bg-violet-500/20"
        />
      )}
    </div>
  );
}
