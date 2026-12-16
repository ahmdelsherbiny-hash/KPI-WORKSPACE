import { useEffect, useRef, useState } from 'react';

interface UseFreePanScrollOptions {
  horizontalWheelOnSpace?: boolean;
  /** Allow grabbing empty whitespace (non-interactive elements) to pan freely */
  panOnWhitespace?: boolean;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      'button, input, textarea, select, a, label, [draggable="true"], [data-no-pan="true"]'
    )
  );
}

/**
 * Enables Figma/Miro-style free 2D canvas panning (grab empty whitespace,
 * middle-mouse drag, or Space + drag) and optional Shift+Wheel horizontal scroll.
 */
export function useFreePanScroll<T extends HTMLElement>({
  horizontalWheelOnSpace = true,
  panOnWhitespace = true,
}: UseFreePanScrollOptions = {}) {
  const containerRef = useRef<T>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);

  const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });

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

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handlePointerDown = (e: PointerEvent) => {
      const isMiddle = e.button === 1;
      const isLeftWhitespace =
        e.button === 0 &&
        (spacePressed || (panOnWhitespace && !isInteractiveTarget(e.target)));

      if (!isMiddle && !isLeftWhitespace) return;
      if (isMiddle) e.preventDefault();

      panStateRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: el.scrollLeft,
        scrollTop: el.scrollTop,
      };
      setIsPanning(true);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!panStateRef.current.active) return;
      const dx = e.clientX - panStateRef.current.startX;
      const dy = e.clientY - panStateRef.current.startY;
      el.scrollLeft = panStateRef.current.scrollLeft - dx;
      el.scrollTop = panStateRef.current.scrollTop - dy;

      // Also scroll window vertically if container has no vertical overflow
      if (el.scrollHeight <= el.clientHeight && Math.abs(dy) > 0) {
        window.scrollBy(0, -e.movementY);
      }
    };

    const handlePointerUp = () => {
      if (!panStateRef.current.active) return;
      panStateRef.current.active = false;
      setIsPanning(false);
    };

    const handleWheel = (e: WheelEvent) => {
      if (!horizontalWheelOnSpace) return;
      // Convert vertical wheel to smooth horizontal scroll when Shift is held
      // OR when hovering the horizontal-only container while scrolling vertically
      if (e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };

    el.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    el.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      el.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      el.removeEventListener('wheel', handleWheel);
    };
  }, [spacePressed, panOnWhitespace, horizontalWheelOnSpace]);

  return {
    containerRef,
    isPanning,
    spacePressed,
  };
}
