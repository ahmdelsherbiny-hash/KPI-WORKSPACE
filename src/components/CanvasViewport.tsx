import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Hand, Maximize2, MousePointer2, ZoomIn, ZoomOut } from 'lucide-react';

interface TransformState {
  x: number;
  y: number;
  zoom: number;
}

interface CanvasViewportProps {
  children: (zoom: number) => React.ReactNode;
  initialZoom?: number;
  minZoom?: number;
  maxZoom?: number;
  className?: string;
  contentClassName?: string;
  resetKey?: string;
  onZoomChange?: (zoom: number) => void;
  extraHudControl?: React.ReactNode;
  dotsOpacity?: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'button, input, textarea, select, a, label, [draggable="true"], [data-no-pan="true"]'
    )
  );
}

/**
 * Infinite-style Draw-Space Viewport:
 * - Intercepts trackpad pinch-to-zoom & Ctrl/Cmd+Wheel with `{ passive: false }` so the browser never zooms.
 * - Trackpad 2-finger swipe & mouse wheel glide freely in 2D (X + Y).
 * - Unbounded wide zoom range (12% to 300%) anchored around the cursor.
 * - Grab empty whitespace, hold Space, use middle mouse button, or toggle Hand tool to pan freely.
 */
export const CanvasViewport: React.FC<CanvasViewportProps> = ({
  children,
  initialZoom = 1,
  minZoom = 0.12,
  maxZoom = 3.0,
  className = '',
  contentClassName = '',
  resetKey,
  onZoomChange,
  extraHudControl,
  dotsOpacity = 0.26,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState<TransformState>({
    x: 20,
    y: 20,
    zoom: initialZoom,
  });
  const transformRef = useRef<TransformState>(transform);
  transformRef.current = transform;

  const [handMode, setHandMode] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const panDragRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  }>({
    active: false,
    startClientX: 0,
    startClientY: 0,
    startX: 0,
    startY: 0,
  });

  const applyTransform = useCallback(
    (next: TransformState) => {
      transformRef.current = next;
      setTransform(next);
      onZoomChange?.(next.zoom);
    },
    [onZoomChange]
  );

  // Reset pan/zoom nicely when switching template or explicit resetKey
  useEffect(() => {
    if (resetKey === undefined) return;
    applyTransform({ x: 20, y: 20, zoom: initialZoom });
  }, [resetKey, initialZoom, applyTransform]);

  // Track Spacebar for temporary hand pan
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Native non-passive wheel listener: handles Trackpad Pinch Zoom + 2D Free Scroll
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      // Allow native scrolling inside explicitly marked scroll sub-panels if needed
      const nativeScroll = (e.target as HTMLElement | null)?.closest(
        '[data-native-scroll="true"]'
      );
      if (nativeScroll && !e.ctrlKey && !e.metaKey) return;

      e.preventDefault();
      const cur = transformRef.current;

      if (e.ctrlKey || e.metaKey) {
        // Trackpad pinch-to-zoom or Ctrl+Wheel (normalize deltaMode)
        const rawDelta =
          e.deltaMode === 1
            ? e.deltaY * 16
            : e.deltaMode === 2
              ? e.deltaY * 240
              : e.deltaY;
        const factor = Math.exp(-rawDelta * 0.0085);
        const nextZoom = clamp(cur.zoom * factor, minZoom, maxZoom);
        if (Math.abs(nextZoom - cur.zoom) < 0.0001) return;

        const rect = el.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const worldX = (cx - cur.x) / cur.zoom;
        const worldY = (cy - cur.y) / cur.zoom;

        applyTransform({
          zoom: nextZoom,
          x: cx - worldX * nextZoom,
          y: cy - worldY * nextZoom,
        });
        return;
      }

      // Free 2D pan via trackpad swipe or mouse wheel
      let dx = e.deltaX;
      let dy = e.deltaY;
      if (e.shiftKey && Math.abs(dx) < 1) {
        dx = dy;
        dy = 0;
      }
      applyTransform({
        ...cur,
        x: cur.x - dx,
        y: cur.y - dy,
      });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [minZoom, maxZoom, applyTransform]);

  // Pointer drag-to-pan (whitespace, middle mouse, Space+drag, or Hand tool)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const onPointerDown = (e: PointerEvent) => {
      const isMiddle = e.button === 1;
      const isPrimaryPan =
        e.button === 0 &&
        (handMode || spacePressed || !isInteractiveTarget(e.target));

      if (!isMiddle && !isPrimaryPan) return;
      if (isMiddle) e.preventDefault();

      const cur = transformRef.current;
      panDragRef.current = {
        active: true,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: cur.x,
        startY: cur.y,
      };
      setIsPanning(true);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!panDragRef.current.active) return;
      const dx = e.clientX - panDragRef.current.startClientX;
      const dy = e.clientY - panDragRef.current.startClientY;
      const cur = transformRef.current;
      applyTransform({
        ...cur,
        x: panDragRef.current.startX + dx,
        y: panDragRef.current.startY + dy,
      });
    };

    const onPointerUp = () => {
      if (!panDragRef.current.active) return;
      panDragRef.current.active = false;
      setIsPanning(false);
    };

    el.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [handMode, spacePressed, applyTransform]);

  const zoomAtCenter = (targetZoom: number) => {
    const el = viewportRef.current;
    const cur = transformRef.current;
    const nextZoom = clamp(targetZoom, minZoom, maxZoom);
    if (!el) {
      applyTransform({ ...cur, zoom: nextZoom });
      return;
    }
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const worldX = (cx - cur.x) / cur.zoom;
    const worldY = (cy - cur.y) / cur.zoom;
    applyTransform({
      zoom: nextZoom,
      x: cx - worldX * nextZoom,
      y: cy - worldY * nextZoom,
    });
  };

  const resetView = () => {
    applyTransform({ x: 20, y: 20, zoom: 1 });
  };

  const gridStep = Math.max(12, 24 * transform.zoom);

  return (
    <div
      ref={viewportRef}
      style={{
        backgroundImage:
          dotsOpacity > 0
            ? `radial-gradient(rgba(148,163,184,${dotsOpacity}) 1px, transparent 1px)`
            : 'none',
        backgroundSize: `${gridStep}px ${gridStep}px`,
        backgroundPosition: `${transform.x}px ${transform.y}px`,
      }}
      className={`relative w-full h-full overflow-clip touch-none bg-[#F9FAFB] ${
        isPanning
          ? 'cursor-grabbing select-none'
          : handMode || spacePressed
            ? 'cursor-grab select-none'
            : 'cursor-default'
      } ${className}`}
    >
      {/* Scaled + Panned Infinite Draw-Space Layer */}
      <div
        style={{
          transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.zoom})`,
          transformOrigin: '0 0',
        }}
        className={`inline-block will-change-transform ${
          handMode || spacePressed ? 'pointer-events-none' : ''
        } ${contentClassName}`}
      >
        {children(transform.zoom)}
      </div>

      {/* Floating Draw-Space Zoom & Hand Control Pill */}
      <div
        data-no-pan="true"
        data-zoom-hud="true"
        className="absolute bottom-4 right-4 z-40 flex items-center gap-1 p-1 rounded-2xl bg-white/92 backdrop-blur-md border border-slate-200/90 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.12)]"
      >
        {extraHudControl && (
          <>
            {extraHudControl}
            <div className="w-px h-4 bg-slate-200 mx-0.5" />
          </>
        )}
        <button
          type="button"
          onClick={() => setHandMode((h) => !h)}
          className={`p-1.5 rounded-xl text-xs transition-colors cursor-pointer ${
            handMode
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
          title={
            handMode
              ? 'Hand Pan Active (click to switch to Select)'
              : 'Hand Pan Tool (or hold Space / drag whitespace)'
          }
        >
          {handMode ? (
            <Hand className="w-3.5 h-3.5" />
          ) : (
            <MousePointer2 className="w-3.5 h-3.5" />
          )}
        </button>

        <div className="w-px h-4 bg-slate-200 mx-0.5" />

        <button
          type="button"
          onClick={() => zoomAtCenter(transform.zoom * 0.8)}
          className="p-1.5 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          title="Zoom Out (down to 12%)"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={resetView}
          className="px-2 py-1 rounded-xl text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer min-w-[46px] text-center"
          title="Reset to 100% & Center"
        >
          {Math.round(transform.zoom * 100)}%
        </button>

        <button
          type="button"
          onClick={() => zoomAtCenter(transform.zoom * 1.25)}
          className="p-1.5 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          title="Zoom In (up to 300%)"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => zoomAtCenter(0.55)}
          className="p-1.5 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          title="Overview (55%)"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
