import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  BarChart3,
  CreditCard,
  GripVertical,
  Move,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import { CATEGORY_COLORS, TYPE_COLORS } from '../config';
import type {
  DataItem,
  FilterState,
  KpiItem,
  KpiStatus,
  LinkingColumnKey,
  LinkingOffsets,
  PreferencesState,
} from '../types';
import { getEffectiveStatus } from '../utils/exportExcel';
import { CanvasViewport } from './CanvasViewport';
import { MiniPieChart, type PieSlice } from './MiniPieChart';

interface PageThreeLinkingProps {
  currentKpis: KpiItem[];
  suggestedKpis: KpiItem[];
  allDataItems: DataItem[];
  statuses: Record<string, KpiStatus>;
  selectedOrder: string[];
  linksByKpi: Record<string, string[]>;
  linksByData: Record<string, string[]>;
  filters: FilterState;
  preferences: PreferencesState;
  compactWidth?: boolean;
  offsets?: LinkingOffsets;
  onOffsetsChange?: (next: LinkingOffsets) => void;
  onToggleCustomLink: (kpiId: string, dataId: string) => void;
  onDropSuggestedKpi?: (kpiId: string) => void;
}

const DEFAULT_OFFSETS: LinkingOffsets = {
  left: { x: 0, y: 0 },
  mid: { x: 0, y: 0 },
  right: { x: 0, y: 0 },
};

interface ComputedPath {
  key: string;
  kpiId: string;
  dataId: string;
  side: 'left' | 'right';
  d: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  highlighted: boolean;
}

function buildTypeSlices(kpis: KpiItem[]): PieSlice[] {
  const counts: Record<string, number> = {
    card: 0,
    chart: 0,
    'early warning': 0,
  };
  for (const k of kpis) {
    counts[k.type] = (counts[k.type] || 0) + 1;
  }
  return [
    { label: 'Card', value: counts.card, color: TYPE_COLORS.card },
    { label: 'Chart', value: counts.chart, color: TYPE_COLORS.chart },
    {
      label: 'Early Warning',
      value: counts['early warning'],
      color: TYPE_COLORS['early warning'],
    },
  ];
}

function buildCategorySlices(kpis: KpiItem[]): PieSlice[] {
  const counts = new Map<string, number>();
  for (const k of kpis) {
    counts.set(k.category, (counts.get(k.category) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([cat, value]) => ({
      label: cat,
      value,
      color: CATEGORY_COLORS[cat] || '#64748B',
    }));
}

export const PageThreeLinking: React.FC<PageThreeLinkingProps> = (props) => {
  const offs = props.offsets || DEFAULT_OFFSETS;
  const hasMovedColumns =
    offs.left.x !== 0 ||
    offs.left.y !== 0 ||
    offs.mid.x !== 0 ||
    offs.mid.y !== 0 ||
    offs.right.x !== 0 ||
    offs.right.y !== 0;

  return (
    <div className="w-full h-[calc(100vh-66px)] overflow-clip">
      <CanvasViewport
        className="w-full h-full"
        initialZoom={props.compactWidth ? 0.56 : 0.88}
        dotsOpacity={props.preferences.dotsOpacity ?? 0.26}
        extraHudControl={
          hasMovedColumns && props.onOffsetsChange ? (
            <button
              type="button"
              onClick={() => props.onOffsetsChange!(DEFAULT_OFFSETS)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors cursor-pointer"
              title="Reset Linking Map containers back to aligned columns"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Columns</span>
            </button>
          ) : undefined
        }
      >
        {(zoom) => <PageThreeLinkingCanvas {...props} zoom={zoom} />}
      </CanvasViewport>
    </div>
  );
};

const PageThreeLinkingCanvas: React.FC<
  PageThreeLinkingProps & { zoom: number }
> = ({
  currentKpis,
  suggestedKpis,
  allDataItems,
  statuses,
  selectedOrder,
  linksByKpi,
  linksByData,
  filters,
  preferences,
  compactWidth,
  offsets: externalOffsets,
  onOffsetsChange,
  zoom,
  onToggleCustomLink,
  onDropSuggestedKpi,
}) => {
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);
  const [dataSearch, setDataSearch] = useState('');
  const [localOffsets, setLocalOffsets] =
    useState<LinkingOffsets>(DEFAULT_OFFSETS);
  const offsets = externalOffsets || localOffsets;
  const offsetsRef = useRef(offsets);
  offsetsRef.current = offsets;

  const setOffsets = useCallback(
    (next: LinkingOffsets) => {
      if (onOffsetsChange) onOffsetsChange(next);
      else setLocalOffsets(next);
    },
    [onOffsetsChange]
  );

  // Hold-to-drag container state
  const [holdingCol, setHoldingCol] = useState<LinkingColumnKey | null>(null);
  const [draggingCol, setDraggingCol] = useState<{
    col: LinkingColumnKey;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdOriginRef = useRef<{ x: number; y: number } | null>(null);
  const justDraggedColRef = useRef(false);
  const [dragConnectFrom, setDragConnectFrom] = useState<{
    kind: 'kpi' | 'data';
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(
    null
  );
  const [rightDropActive, setRightDropActive] = useState(false);

  const canvasRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Map<string, HTMLElement>>(new Map());
  const [paths, setPaths] = useState<ComputedPath[]>([]);

  const setNodeRef = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (el) nodeRefs.current.set(key, el);
      else nodeRefs.current.delete(key);
    },
    []
  );

  // Active Current KPIs (respecting exclusions & category/type filters)
  const visibleCurrentKpis = useMemo(() => {
    return currentKpis.filter((k) => {
      const eff = getEffectiveStatus(k.id, 'current', statuses);
      if (eff === 'excluded') return false;
      if (filters.visibleCategories[k.category] === false) return false;
      if (filters.visibleSubCategories[k.subCategory] === false) return false;
      if (filters.visibleTypes[k.type] === false) return false;
      return true;
    });
  }, [currentKpis, statuses, filters]);

  // Selected New KPIs in real time (ordered by selectedOrder then natural order)
  const visibleNewKpis = useMemo(() => {
    const orderIdx = new Map<string, number>();
    selectedOrder.forEach((id, i) => orderIdx.set(id, i));

    return suggestedKpis
      .filter((k) => {
        const eff = getEffectiveStatus(k.id, 'suggested', statuses);
        if (eff !== 'selected') return false;
        if (filters.visibleCategories[k.category] === false) return false;
        if (filters.visibleTypes[k.type] === false) return false;
        return true;
      })
      .sort((a, b) => {
        const ia = orderIdx.has(a.id) ? orderIdx.get(a.id)! : 9999 + a.row;
        const ib = orderIdx.has(b.id) ? orderIdx.get(b.id)! : 9999 + b.row;
        return ia - ib;
      });
  }, [suggestedKpis, statuses, selectedOrder, filters]);

  // Middle column Data items
  const activeKpiIdsSet = useMemo(() => {
    const s = new Set<string>();
    visibleCurrentKpis.forEach((k) => s.add(k.id));
    visibleNewKpis.forEach((k) => s.add(k.id));
    return s;
  }, [visibleCurrentKpis, visibleNewKpis]);

  const visibleDataItems = useMemo(() => {
    const q = dataSearch.trim().toLowerCase();
    return allDataItems.filter((d) => {
      // Only show synthesized New P2 questions if at least one selected New KPI links to them
      if (d.isNewP2) {
        const linked = (linksByData[d.id] || []).some((kid) =>
          activeKpiIdsSet.has(kid)
        );
        if (!linked) return false;
      }
      if (q) {
        return d.text.toLowerCase().includes(q);
      }
      return true;
    });
  }, [allDataItems, linksByData, activeKpiIdsSet, dataSearch]);

  // Stats for headers above each column
  const currentTypeSlices = useMemo(
    () => buildTypeSlices(visibleCurrentKpis),
    [visibleCurrentKpis]
  );
  const currentCatSlices = useMemo(
    () => buildCategorySlices(visibleCurrentKpis),
    [visibleCurrentKpis]
  );

  const newTypeSlices = useMemo(
    () => buildTypeSlices(visibleNewKpis),
    [visibleNewKpis]
  );
  const newCatSlices = useMemo(
    () => buildCategorySlices(visibleNewKpis),
    [visibleNewKpis]
  );

  const dataStats = useMemo(() => {
    let usedCount = 0;
    let newP2Count = 0;
    let existingCount = 0;
    for (const d of visibleDataItems) {
      if (d.isNewP2) newP2Count++;
      else existingCount++;
      const linked = (linksByData[d.id] || []).some((kid) =>
        activeKpiIdsSet.has(kid)
      );
      if (linked) usedCount++;
    }
    const unusedCount = Math.max(0, visibleDataItems.length - usedCount);
    return {
      total: visibleDataItems.length,
      coverageSlices: [
        { label: 'Linked', value: usedCount, color: '#2563EB' },
        { label: 'Unused', value: unusedCount, color: '#CBD5E1' },
      ] as PieSlice[],
      sourceSlices: [
        { label: 'Sheet1 A', value: existingCount, color: '#0EA5E9' },
        { label: 'New P2', value: newP2Count, color: '#10B981' },
      ] as PieSlice[],
    };
  }, [visibleDataItems, linksByData, activeKpiIdsSet]);

  const togglePin = useCallback((id: string) => {
    setPinnedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);

  // Clear all pins when clicking empty whitespace outside the 3 column containers
  const bgPressRef = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          '[data-linking-container="true"], header, [data-zoom-hud="true"], button'
        )
      ) {
        bgPressRef.current = null;
        return;
      }
      bgPressRef.current = { x: e.clientX, y: e.clientY };
    };

    const onUp = (e: PointerEvent) => {
      if (!bgPressRef.current) return;
      const dist = Math.hypot(
        e.clientX - bgPressRef.current.x,
        e.clientY - bgPressRef.current.y
      );
      bgPressRef.current = null;
      if (dist < 6) {
        setPinnedIds([]);
      }
    };

    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const hasAnyFocus = pinnedIds.length > 0 || hoveredId !== null;

  const isPairHighlighted = useCallback(
    (kpiId: string, dataId: string) =>
      pinnedSet.has(kpiId) ||
      pinnedSet.has(dataId) ||
      hoveredId === kpiId ||
      hoveredId === dataId,
    [pinnedSet, hoveredId]
  );

  // Compute SVG Bezier curves across full-height columns (normalized by canvas zoom)
  const recomputePaths = useCallback(() => {
    const container = canvasRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const z = zoomRef.current || 1;

    const nextPaths: ComputedPath[] = [];

    // Left column (Current KPIs) -> Middle column (Data)
    for (const kpi of visibleCurrentKpis) {
      const kpiEl = nodeRefs.current.get(`kpi-${kpi.id}`);
      if (!kpiEl) continue;
      const kRect = kpiEl.getBoundingClientRect();

      const x1 = (kRect.right - cRect.left) / z;
      const y1 = (kRect.top + kRect.height / 2 - cRect.top) / z;
      const color = CATEGORY_COLORS[kpi.category] || '#2563EB';

      for (const dataId of linksByKpi[kpi.id] || []) {
        const dataEl = nodeRefs.current.get(`data-${dataId}`);
        if (!dataEl) continue;
        const dRect = dataEl.getBoundingClientRect();

        const x2 = (dRect.left - cRect.left) / z;
        const y2 = (dRect.top + dRect.height / 2 - cRect.top) / z;
        const dx = Math.max(36, Math.abs(x2 - x1) * 0.5);
        const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

        nextPaths.push({
          key: `L-${kpi.id}-${dataId}`,
          kpiId: kpi.id,
          dataId,
          side: 'left',
          d,
          x1,
          y1,
          x2,
          y2,
          color,
          highlighted: isPairHighlighted(kpi.id, dataId),
        });
      }
    }

    // Middle column (Data) -> Right column (New KPIs)
    for (const kpi of visibleNewKpis) {
      const kpiEl = nodeRefs.current.get(`kpi-${kpi.id}`);
      if (!kpiEl) continue;
      const kRect = kpiEl.getBoundingClientRect();

      const x2 = (kRect.left - cRect.left) / z;
      const y2 = (kRect.top + kRect.height / 2 - cRect.top) / z;
      const color = CATEGORY_COLORS[kpi.category] || '#10B981';

      for (const dataId of linksByKpi[kpi.id] || []) {
        const dataEl = nodeRefs.current.get(`data-${dataId}`);
        if (!dataEl) continue;
        const dRect = dataEl.getBoundingClientRect();

        const x1 = (dRect.right - cRect.left) / z;
        const y1 = (dRect.top + dRect.height / 2 - cRect.top) / z;
        const dx = Math.max(36, Math.abs(x2 - x1) * 0.5);
        const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

        nextPaths.push({
          key: `R-${kpi.id}-${dataId}`,
          kpiId: kpi.id,
          dataId,
          side: 'right',
          d,
          x1,
          y1,
          x2,
          y2,
          color,
          highlighted: isPairHighlighted(kpi.id, dataId),
        });
      }
    }

    setPaths(nextPaths);
  }, [visibleCurrentKpis, visibleNewKpis, linksByKpi, isPairHighlighted]);

  useLayoutEffect(() => {
    const raf = requestAnimationFrame(recomputePaths);
    return () => cancelAnimationFrame(raf);
  }, [recomputePaths, visibleDataItems, offsets, compactWidth]);

  useEffect(() => {
    let rafId = 0;
    const schedule = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(recomputePaths);
    };

    const obs = new ResizeObserver(schedule);
    if (canvasRef.current) obs.observe(canvasRef.current);

    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      obs.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule);
    };
  }, [recomputePaths]);

  // Manual pointer drag-to-connect handler
  useEffect(() => {
    if (!dragConnectFrom) return;

    const handleMove = (e: PointerEvent) => {
      const cRect = canvasRef.current?.getBoundingClientRect();
      if (!cRect) return;
      const z = zoomRef.current || 1;
      setPointerPos({
        x: (e.clientX - cRect.left) / z,
        y: (e.clientY - cRect.top) / z,
      });
    };

    const handleUp = () => {
      setDragConnectFrom(null);
      setPointerPos(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragConnectFrom]);

  const startPortDrag = (
    kind: 'kpi' | 'data',
    id: string,
    e: React.PointerEvent
  ) => {
    e.stopPropagation();
    const cRect = canvasRef.current?.getBoundingClientRect();
    const tRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (!cRect) return;
    const z = zoomRef.current || 1;
    const x = (tRect.left + tRect.width / 2 - cRect.left) / z;
    const y = (tRect.top + tRect.height / 2 - cRect.top) / z;
    setDragConnectFrom({ kind, id, x, y });
    setPointerPos({ x, y });
  };

  const finishPortDrag = (targetKind: 'kpi' | 'data', targetId: string) => {
    if (!dragConnectFrom) return;
    if (dragConnectFrom.kind !== targetKind) {
      const kpiId =
        dragConnectFrom.kind === 'kpi' ? dragConnectFrom.id : targetId;
      const dataId =
        dragConnectFrom.kind === 'data' ? dragConnectFrom.id : targetId;
      onToggleCustomLink(kpiId, dataId);
    }
    setDragConnectFrom(null);
    setPointerPos(null);
  };

  // Hold-to-drag & instant header-grip drag for the 3 column containers
  const clearHold = useCallback(() => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldingCol(null);
    holdOriginRef.current = null;
  }, []);

  const startImmediateColDrag = (
    col: LinkingColumnKey,
    clientX: number,
    clientY: number
  ) => {
    const cur = offsetsRef.current[col];
    setDraggingCol({
      col,
      startClientX: clientX,
      startClientY: clientY,
      origX: cur.x,
      origY: cur.y,
    });
  };

  const handleColPointerDown = (
    col: LinkingColumnKey,
    e: React.PointerEvent
  ) => {
    if (e.button !== 0) return;
    if ((e.target as Element).closest('input, button[title*="Drag to"]')) {
      return;
    }
    e.stopPropagation();
    holdOriginRef.current = { x: e.clientX, y: e.clientY };
    setHoldingCol(col);
    const cx = e.clientX;
    const cy = e.clientY;
    holdTimerRef.current = window.setTimeout(() => {
      setHoldingCol(null);
      holdOriginRef.current = null;
      startImmediateColDrag(col, cx, cy);
    }, 1050);
  };

  const handleColPointerMove = (e: React.PointerEvent) => {
    if (!holdOriginRef.current) return;
    const dist = Math.hypot(
      e.clientX - holdOriginRef.current.x,
      e.clientY - holdOriginRef.current.y
    );
    if (dist > 8) {
      clearHold();
    }
  };

  useEffect(() => {
    if (!draggingCol) return;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const onMove = (e: PointerEvent) => {
      const z = zoomRef.current || 1;
      const dx = (e.clientX - draggingCol.startClientX) / z;
      const dy = (e.clientY - draggingCol.startClientY) / z;
      setOffsets({
        ...offsetsRef.current,
        [draggingCol.col]: {
          x: Math.round(draggingCol.origX + dx),
          y: Math.round(draggingCol.origY + dy),
        },
      });
    };

    const onUp = () => {
      justDraggedColRef.current = true;
      window.setTimeout(() => {
        justDraggedColRef.current = false;
      }, 150);
      setDraggingCol(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingCol, setOffsets]);

  const renderTypeIcon = (typ: KpiItem['type']) => {
    if (typ === 'chart')
      return <BarChart3 className="w-3 h-3 text-emerald-600 shrink-0" />;
    if (typ === 'early warning')
      return <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />;
    return <CreditCard className="w-3 h-3 text-blue-600 shrink-0" />;
  };

  return (
    <div className="flex flex-col gap-3 px-4 py-4 w-[1340px]">
      {/* 3-Column Free-Scrolling Linking Canvas + Curved SVG Bezier Layer */}
      <div
        ref={canvasRef}
        className="relative grid grid-cols-3 gap-8 lg:gap-14 items-start pb-12"
      >
        {/* SVG Overlay for Curved Linking Paths */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none z-20 overflow-visible"
          aria-hidden="true"
        >
          {paths.map((p) => {
            const baseInactive =
              preferences.inactiveLinkOpacity ??
              (preferences.linkVisibility === 'hidden'
                ? 0
                : preferences.linkVisibility === 'subtle'
                  ? 0.22
                  : 0.06);
            const opacity = p.highlighted
              ? 1
              : hasAnyFocus
                ? baseInactive === 0
                  ? 0
                  : Math.min(baseInactive * 0.25, 0.14)
                : baseInactive;
            const strokeWidth = p.highlighted ? 3.1 : 1.2;

            return (
              <g key={p.key} className="transition-opacity duration-200">
                {p.highlighted && (
                  <path
                    d={p.d}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={5.5}
                    strokeOpacity={0.85}
                    strokeLinecap="round"
                  />
                )}
                <path
                  d={p.d}
                  fill="none"
                  stroke={p.color}
                  strokeWidth={strokeWidth}
                  strokeOpacity={opacity}
                  strokeLinecap="round"
                  className="transition-all duration-200"
                />
                {p.highlighted && (
                  <>
                    <circle cx={p.x1} cy={p.y1} r={4} fill={p.color} stroke="#ffffff" strokeWidth={1.2} />
                    <circle cx={p.x2} cy={p.y2} r={4} fill={p.color} stroke="#ffffff" strokeWidth={1.2} />
                  </>
                )}
              </g>
            );
          })}

          {/* Live Drag-to-Connect Preview Curve */}
          {dragConnectFrom && pointerPos && (
            <path
              d={`M ${dragConnectFrom.x} ${dragConnectFrom.y} C ${
                (dragConnectFrom.x + pointerPos.x) / 2
              } ${dragConnectFrom.y}, ${(dragConnectFrom.x + pointerPos.x) / 2} ${
                pointerPos.y
              }, ${pointerPos.x} ${pointerPos.y}`}
              fill="none"
              stroke="#2563EB"
              strokeWidth={2.2}
              strokeDasharray="5 4"
            />
          )}
        </svg>

        {/* Left Column: Current KPIs */}
        <section
          data-no-pan="true"
          data-linking-container="true"
          onPointerDown={(e) => handleColPointerDown('left', e)}
          onPointerMove={handleColPointerMove}
          onPointerUp={clearHold}
          onPointerLeave={clearHold}
          onPointerCancel={clearHold}
          style={{
            transform: `translate3d(${offsets.left.x}px, ${offsets.left.y}px, 0)`,
          }}
          className={`relative surface-card flex flex-col overflow-visible select-none transition-shadow ${
            draggingCol?.col === 'left'
              ? 'z-30 ring-2 ring-blue-500 shadow-xl cursor-grabbing'
              : 'z-10'
          }`}
        >
          {/* Hold progress indicator */}
          <div
            className={`absolute top-0 left-0 h-[3px] rounded-t-2xl bg-blue-500 transition-all pointer-events-none ${
              holdingCol === 'left' ? 'w-full duration-[1050ms] ease-linear' : 'w-0 duration-100'
            }`}
          />
          <div className="px-4 py-3 border-b border-slate-100 rounded-t-2xl flex flex-col gap-2.5 bg-white/95 backdrop-blur-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    clearHold();
                    startImmediateColDrag('left', e.clientX, e.clientY);
                  }}
                  title="Drag to reposition container (or hold container ~1s)"
                  className="p-1 -ml-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-grab active:cursor-grabbing touch-none"
                >
                  <GripVertical className="w-3.5 h-3.5 pointer-events-none" />
                </button>
                <span className="text-xs font-semibold text-slate-900">
                  Current KPIs
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {draggingCol?.col === 'left' && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                    <Move className="w-2.5 h-2.5" /> Moving
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                  {visibleCurrentKpis.length} active
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <MiniPieChart title="By Type" slices={currentTypeSlices} />
              <MiniPieChart title="By Category" slices={currentCatSlices} />
            </div>
          </div>

          <div className="p-2.5 flex flex-col gap-1.5">
            {visibleCurrentKpis.map((kpi) => {
              const linkedData = linksByKpi[kpi.id] || [];
              const linkedCount = linkedData.length;
              const isPinned = pinnedSet.has(kpi.id);
              const isHovered = hoveredId === kpi.id;
              const isConnected = linkedData.some(
                (dId) => pinnedSet.has(dId) || hoveredId === dId
              );

              return (
                <div
                  key={kpi.id}
                  ref={setNodeRef(`kpi-${kpi.id}`)}
                  onMouseEnter={() => setHoveredId(kpi.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => {
                    if (justDraggedColRef.current) return;
                    togglePin(kpi.id);
                  }}
                  onPointerUp={() => finishPortDrag('kpi', kpi.id)}
                  className={`relative pr-5 pl-3 py-2 rounded-xl border text-left transition-all cursor-pointer select-none ${
                    isPinned
                      ? 'bg-blue-50/90 border-blue-400 ring-1 ring-blue-300 shadow-xs'
                      : isHovered || isConnected
                        ? 'bg-blue-50/60 border-blue-300 shadow-xs'
                        : 'bg-white border-slate-200/70 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <div className="mt-0.5">{renderTypeIcon(kpi.type)}</div>
                    <div className="min-w-0 flex-1">
                      <p
                        dir="auto"
                        className="text-[12px] font-medium text-slate-800 leading-snug"
                      >
                        {kpi.name}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-400">
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{
                            backgroundColor:
                              CATEGORY_COLORS[kpi.category] || '#64748B',
                          }}
                        />
                        <span className="truncate">{kpi.category}</span>
                        <span>·</span>
                        <span>{linkedCount} links</span>
                      </div>
                    </div>
                  </div>

                  {/* Right Connection Port (matching linking.png) */}
                  <button
                    type="button"
                    onPointerDown={(e) => startPortDrag('kpi', kpi.id, e)}
                    title="Drag to Data field to link/unlink"
                    className="absolute -right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white border-2 border-slate-300 hover:border-blue-600 hover:scale-110 transition-all cursor-crosshair shadow-2xs"
                  />
                </div>
              );
            })}
          </div>
        </section>

        {/* Middle Column: Data Inputs */}
        <section
          data-no-pan="true"
          data-linking-container="true"
          onPointerDown={(e) => handleColPointerDown('mid', e)}
          onPointerMove={handleColPointerMove}
          onPointerUp={clearHold}
          onPointerLeave={clearHold}
          onPointerCancel={clearHold}
          style={{
            transform: `translate3d(${offsets.mid.x}px, ${offsets.mid.y}px, 0)`,
          }}
          className={`relative surface-card flex flex-col overflow-visible select-none transition-shadow ${
            draggingCol?.col === 'mid'
              ? 'z-30 ring-2 ring-blue-500 shadow-xl cursor-grabbing'
              : 'z-10'
          }`}
        >
          <div
            className={`absolute top-0 left-0 h-[3px] rounded-t-2xl bg-blue-500 transition-all pointer-events-none ${
              holdingCol === 'mid' ? 'w-full duration-[1050ms] ease-linear' : 'w-0 duration-100'
            }`}
          />
          <div className="px-3.5 py-3 border-b border-slate-100 rounded-t-2xl flex flex-col gap-2.5 bg-white/95 backdrop-blur-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    clearHold();
                    startImmediateColDrag('mid', e.clientX, e.clientY);
                  }}
                  title="Drag to reposition container (or hold container ~1s)"
                  className="p-1 -ml-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-grab active:cursor-grabbing touch-none"
                >
                  <GripVertical className="w-3.5 h-3.5 pointer-events-none" />
                </button>
                <span className="text-xs font-semibold text-slate-900">
                  Data Inputs (Col A + P2)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {draggingCol?.col === 'mid' && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                    <Move className="w-2.5 h-2.5" /> Moving
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700">
                  {dataStats.total} fields
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <MiniPieChart title="Usage" slices={dataStats.coverageSlices} />
              <MiniPieChart title="Source" slices={dataStats.sourceSlices} />
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={dataSearch}
                onChange={(e) => setDataSearch(e.target.value)}
                placeholder="Filter Data fields..."
                className="w-full pl-8 pr-3 py-1 rounded-lg text-[11px] border border-slate-200 bg-white select-text focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          </div>

          <div className="p-2.5 flex flex-col gap-1.5">
            {visibleDataItems.map((dataItem) => {
              const linkedKpis = (linksByData[dataItem.id] || []).filter((id) =>
                activeKpiIdsSet.has(id)
              );
              const isPinned = pinnedSet.has(dataItem.id);
              const isHovered = hoveredId === dataItem.id;
              const isConnected = linkedKpis.some(
                (kId) => pinnedSet.has(kId) || hoveredId === kId
              );

              return (
                <div
                  key={dataItem.id}
                  ref={setNodeRef(`data-${dataItem.id}`)}
                  onMouseEnter={() => setHoveredId(dataItem.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => {
                    if (justDraggedColRef.current) return;
                    togglePin(dataItem.id);
                  }}
                  onPointerUp={() => finishPortDrag('data', dataItem.id)}
                  className={`group relative px-4 py-2 rounded-xl border transition-all cursor-pointer select-none ${
                    isPinned
                      ? 'bg-blue-50/90 border-blue-400 ring-1 ring-blue-300 shadow-xs'
                      : isHovered || isConnected
                        ? 'bg-blue-50/65 border-blue-300 shadow-xs'
                        : dataItem.isNewP2
                          ? 'bg-emerald-50/40 border-emerald-200/80 hover:border-emerald-300'
                          : linkedKpis.length > 0
                            ? 'bg-white border-slate-200/80 hover:border-slate-300'
                            : 'bg-slate-50/60 border-slate-100 text-slate-500 hover:border-slate-200'
                  }`}
                >
                  {/* Left Port */}
                  <button
                    type="button"
                    onPointerDown={(e) => startPortDrag('data', dataItem.id, e)}
                    title="Drag to KPI to link/unlink"
                    className="absolute -left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-slate-300 hover:border-blue-600 hover:scale-110 transition-all cursor-crosshair"
                  />

                  <div className="flex items-start justify-between gap-2">
                    <p
                      dir="auto"
                      className="text-[11.5px] font-medium text-slate-800 leading-snug flex-1"
                    >
                      {dataItem.text}
                    </p>
                    <div className="flex items-center gap-1 shrink-0 mt-0.5">
                      {dataItem.isNewP2 && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-emerald-100 text-emerald-800">
                          <Sparkles className="w-2.5 h-2.5" />
                          P2
                        </span>
                      )}
                      {linkedKpis.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                          {linkedKpis.length}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Port */}
                  <button
                    type="button"
                    onPointerDown={(e) => startPortDrag('data', dataItem.id, e)}
                    title="Drag to KPI to link/unlink"
                    className="absolute -right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-slate-300 hover:border-blue-600 hover:scale-110 transition-all cursor-crosshair"
                  />
                </div>
              );
            })}
          </div>
        </section>

        {/* Right Column: New Selected KPIs (also dropzone in Split View) */}
        <section
          data-no-pan="true"
          data-linking-container="true"
          onPointerDown={(e) => handleColPointerDown('right', e)}
          onPointerMove={handleColPointerMove}
          onPointerUp={clearHold}
          onPointerLeave={clearHold}
          onPointerCancel={clearHold}
          style={{
            transform: `translate3d(${offsets.right.x}px, ${offsets.right.y}px, 0)`,
          }}
          onDragOver={(e) => {
            if (onDropSuggestedKpi) {
              e.preventDefault();
              setRightDropActive(true);
            }
          }}
          onDragLeave={() => setRightDropActive(false)}
          onDrop={(e) => {
            if (!onDropSuggestedKpi) return;
            e.preventDefault();
            setRightDropActive(false);
            const kpiId = e.dataTransfer.getData('text/kpi-id');
            if (kpiId) onDropSuggestedKpi(kpiId);
          }}
          className={`relative surface-card flex flex-col overflow-visible select-none transition-shadow ${
            draggingCol?.col === 'right'
              ? 'z-30 ring-2 ring-blue-500 shadow-xl cursor-grabbing'
              : 'z-10'
          } ${
            rightDropActive ? 'ring-2 ring-emerald-500 border-emerald-400' : ''
          }`}
        >
          <div
            className={`absolute top-0 left-0 h-[3px] rounded-t-2xl bg-blue-500 transition-all pointer-events-none ${
              holdingCol === 'right' ? 'w-full duration-[1050ms] ease-linear' : 'w-0 duration-100'
            }`}
          />
          <div className="px-4 py-3 border-b border-slate-100 rounded-t-2xl flex flex-col gap-2.5 bg-emerald-50/75 backdrop-blur-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    clearHold();
                    startImmediateColDrag('right', e.clientX, e.clientY);
                  }}
                  title="Drag to reposition container (or hold container ~1s)"
                  className="p-1 -ml-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-emerald-100/70 cursor-grab active:cursor-grabbing touch-none"
                >
                  <GripVertical className="w-3.5 h-3.5 pointer-events-none" />
                </button>
                <span className="text-xs font-semibold text-slate-900">
                  New Selected KPIs
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {draggingCol?.col === 'right' && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                    <Move className="w-2.5 h-2.5" /> Moving
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
                  {visibleNewKpis.length} selected
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <MiniPieChart title="By Type" slices={newTypeSlices} />
              <MiniPieChart title="By Category" slices={newCatSlices} />
            </div>
          </div>

          <div className="p-2.5 flex flex-col gap-1.5">
            {visibleNewKpis.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-12 text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl m-1">
                <span>
                  Select KPIs in Workspace (left-click or drag here) to watch links appear in real time
                </span>
              </div>
            ) : (
              visibleNewKpis.map((kpi) => {
                const linkedData = linksByKpi[kpi.id] || [];
                const linkedCount = linkedData.length;
                const isPinned = pinnedSet.has(kpi.id);
                const isHovered = hoveredId === kpi.id;
                const isConnected = linkedData.some(
                  (dId) => pinnedSet.has(dId) || hoveredId === dId
                );

                return (
                  <div
                    key={kpi.id}
                    ref={setNodeRef(`kpi-${kpi.id}`)}
                    onMouseEnter={() => setHoveredId(kpi.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => {
                      if (justDraggedColRef.current) return;
                      togglePin(kpi.id);
                    }}
                    onPointerUp={() => finishPortDrag('kpi', kpi.id)}
                    className={`relative pl-5 pr-3 py-2 rounded-xl border transition-all cursor-pointer select-none ${
                      isPinned
                        ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-300 shadow-xs'
                        : isHovered || isConnected
                          ? 'bg-emerald-50/75 border-emerald-300 shadow-xs'
                          : 'bg-white border-emerald-200/70 hover:border-emerald-300'
                    }`}
                  >
                    {/* Left Connection Port */}
                    <button
                      type="button"
                      onPointerDown={(e) => startPortDrag('kpi', kpi.id, e)}
                      title="Drag to Data field to link/unlink"
                      className="absolute -left-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white border-2 border-emerald-400 hover:border-blue-600 hover:scale-110 transition-all cursor-crosshair shadow-2xs"
                    />

                    <div className="flex items-start gap-2">
                      <div className="mt-0.5">{renderTypeIcon(kpi.type)}</div>
                      <div className="min-w-0 flex-1">
                        <p
                          dir="auto"
                          className="text-[12px] font-medium text-slate-900 leading-snug"
                        >
                          {kpi.name}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-500">
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-medium">
                            {kpi.subCategory}
                          </span>
                          <span className="truncate">{kpi.category}</span>
                          <span>·</span>
                          <span>{linkedCount} links</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
