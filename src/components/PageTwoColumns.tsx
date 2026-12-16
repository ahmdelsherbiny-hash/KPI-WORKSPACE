import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCheck,
  CreditCard,
  GripVertical,
  Inbox,
  RotateCcw,
  X,
} from 'lucide-react';
import { CATEGORY_COLORS, SUB_CATEGORIES } from '../config';
import { CanvasViewport } from './CanvasViewport';
import { VisualEquation } from './VisualEquation';
import type {
  FilterState,
  KpiItem,
  KpiStatus,
  PreferencesState,
  SubCategory,
} from '../types';
import { getEffectiveStatus } from '../utils/exportExcel';

interface PageTwoColumnsProps {
  categories: string[];
  allKpis: KpiItem[];
  statuses: Record<string, KpiStatus>;
  selectedOrder: string[];
  filters: FilterState;
  preferences: PreferencesState;
  compactWidth?: boolean;
  onSetKpiStatus: (kpi: KpiItem, nextStatus: KpiStatus) => void;
  onReorderColumns: (nextOrder: string[]) => void;
  onAddToSelectedTray: (kpi: KpiItem) => void;
  onReorderSelectedTray: (nextOrder: string[]) => void;
  onRemoveFromSelectedTray: (kpiId: string) => void;
  onBulkColumnStatus: (category: string, status: KpiStatus) => void;
}

export const PageTwoColumns: React.FC<PageTwoColumnsProps> = ({
  categories,
  allKpis,
  statuses,
  selectedOrder,
  filters,
  preferences,
  compactWidth = false,
  onSetKpiStatus,
  onReorderColumns,
  onAddToSelectedTray,
  onReorderSelectedTray,
  onRemoveFromSelectedTray,
  onBulkColumnStatus,
}) => {
  const [hoveredFormula, setHoveredFormula] = useState<{
    kpi: KpiItem;
    x: number;
    y: number;
  } | null>(null);
  const [draggedKpiId, setDraggedKpiId] = useState<string | null>(null);
  const [draggedColumn, setDraggedColumn] = useState<string | null>(null);
  const [trayDropActive, setTrayDropActive] = useState(false);

  const visibleCategories = useMemo(
    () => categories.filter((c) => filters.visibleCategories[c] !== false),
    [categories, filters.visibleCategories]
  );

  const kpiMap = useMemo(
    () => new Map(allKpis.map((k) => [k.id, k])),
    [allKpis]
  );

  const filteredByCatAndSub = useMemo(() => {
    const q = filters.searchQuery.trim().toLowerCase();
    const map = new Map<string, Record<SubCategory, KpiItem[]>>();

    for (const cat of visibleCategories) {
      map.set(cat, {
        'Current KPIs': [],
        P1: [],
        P2: [],
        'Eng. Zain': [],
      });
    }

    for (const kpi of allKpis) {
      if (!map.has(kpi.category)) continue;
      if (filters.visibleSubCategories[kpi.subCategory] === false) continue;
      if (filters.visibleTypes[kpi.type] === false) continue;

      const eff = getEffectiveStatus(kpi.id, kpi.source, statuses);
      if (!preferences.showExcluded && eff === 'excluded') continue;

      if (q) {
        const hay = `${kpi.name} ${kpi.formula} ${kpi.required}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      map.get(kpi.category)![kpi.subCategory].push(kpi);
    }

    return map;
  }, [
    allKpis,
    visibleCategories,
    filters,
    statuses,
    preferences.showExcluded,
  ]);

  // Selected New KPIs tray items (plus any explicitly dragged Current KPIs)
  const selectedSuggestedTray = useMemo(() => {
    const ordered: KpiItem[] = [];
    const seen = new Set<string>();
    for (const id of selectedOrder) {
      const item = kpiMap.get(id);
      if (
        item &&
        getEffectiveStatus(item.id, item.source, statuses) === 'selected'
      ) {
        ordered.push(item);
        seen.add(id);
      }
    }
    for (const kpi of allKpis) {
      if (
        kpi.source === 'suggested' &&
        !seen.has(kpi.id) &&
        getEffectiveStatus(kpi.id, kpi.source, statuses) === 'selected'
      ) {
        ordered.push(kpi);
      }
    }
    return ordered;
  }, [selectedOrder, kpiMap, allKpis, statuses]);

  const handleLeftClick = (kpi: KpiItem) => {
    const current = getEffectiveStatus(kpi.id, kpi.source, statuses);
    if (kpi.source === 'current') {
      // Current KPIs start selected; clicking excluded toggles back to selected
      onSetKpiStatus(kpi, current === 'selected' ? 'neutral' : 'selected');
    } else {
      onSetKpiStatus(kpi, current === 'selected' ? 'neutral' : 'selected');
    }
  };

  const handleRightClick = (e: React.MouseEvent, kpi: KpiItem) => {
    e.preventDefault();
    const current = getEffectiveStatus(kpi.id, kpi.source, statuses);
    const fallback: KpiStatus = kpi.source === 'current' ? 'selected' : 'neutral';
    onSetKpiStatus(kpi, current === 'excluded' ? fallback : 'excluded');
  };

  const handleColumnDrop = (targetCat: string) => {
    if (!draggedColumn || draggedColumn === targetCat) return;
    const next = [...categories];
    const fromIdx = next.indexOf(draggedColumn);
    const toIdx = next.indexOf(targetCat);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onReorderColumns(next);
    setDraggedColumn(null);
  };

  const handleTrayDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setTrayDropActive(false);
    const kpiId = e.dataTransfer.getData('text/kpi-id') || draggedKpiId;
    if (!kpiId) return;
    const kpi = kpiMap.get(kpiId);
    if (kpi) {
      onAddToSelectedTray(kpi);
    }
    setDraggedKpiId(null);
  };

  const handleTrayItemDrop = (targetKpiId: string, e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceId = e.dataTransfer.getData('text/kpi-id') || draggedKpiId;
    if (!sourceId || sourceId === targetKpiId) return;
    const currentList = selectedSuggestedTray.map((k) => k.id);
    if (!currentList.includes(sourceId)) {
      const kpi = kpiMap.get(sourceId);
      if (kpi) onAddToSelectedTray(kpi);
      return;
    }
    const next = [...currentList];
    const fromIdx = next.indexOf(sourceId);
    const toIdx = next.indexOf(targetKpiId);
    if (fromIdx !== -1 && toIdx !== -1) {
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      onReorderSelectedTray(next);
    }
    setDraggedKpiId(null);
  };

  const renderTypeIcon = (typ: KpiItem['type']) => {
    if (typ === 'chart') {
      return <BarChart3 className="w-3 h-3 text-emerald-600 shrink-0" />;
    }
    if (typ === 'early warning') {
      return <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />;
    }
    return <CreditCard className="w-3 h-3 text-blue-600 shrink-0" />;
  };

  return (
    <div className="relative flex flex-col lg:flex-row gap-4 h-[calc(100vh-66px)] px-3 lg:px-5 py-3 overflow-clip">
      {/* Infinite Draw-Space Columns Canvas (zoom 12%-300%, 2D pan) */}
      <CanvasViewport
        className="flex-1 min-w-0 rounded-2xl border border-slate-200/70"
        initialZoom={compactWidth ? 0.82 : 0.95}
        dotsOpacity={preferences.dotsOpacity ?? 0.26}
      >
        {() => (
          <div className="inline-flex gap-3.5 items-start p-3">
          {visibleCategories.map((cat) => {
            const groups = filteredByCatAndSub.get(cat);
            if (!groups) return null;

            const allInCol = SUB_CATEGORIES.flatMap((s) => groups[s]);
            const selectedInCol = allInCol.filter(
              (k) =>
                getEffectiveStatus(k.id, k.source, statuses) === 'selected'
            ).length;
            const accent = CATEGORY_COLORS[cat] || '#64748B';

            return (
              <div
                key={cat}
                onDragOver={(e) => {
                  if (draggedColumn) e.preventDefault();
                }}
                onDrop={() => handleColumnDrop(cat)}
                className={`surface-card flex flex-col shrink-0 transition-all ${
                  compactWidth ? 'w-[255px]' : 'w-[285px]'
                } ${
                  draggedColumn === cat ? 'opacity-50 scale-[0.99]' : ''
                }`}
              >
                {/* Column Pill Header matching column.png */}
                <div
                  draggable={!preferences.presentationMode}
                  onDragStart={(e) => {
                    setDraggedColumn(cat);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => setDraggedColumn(null)}
                  className="p-2.5 border-b border-slate-100"
                >
                  <div className="group flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300/90 bg-slate-50/75 hover:bg-slate-100/70 transition-colors cursor-grab active:cursor-grabbing">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: accent }}
                      />
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {cat}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {!preferences.presentationMode && (
                        <div className="hidden group-hover:flex items-center gap-0.5 mr-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onBulkColumnStatus(cat, 'selected');
                            }}
                            className="p-1 rounded-md text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                            title="Select all in column"
                          >
                            <CheckCheck className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onBulkColumnStatus(cat, 'neutral');
                            }}
                            className="p-1 rounded-md text-slate-500 hover:bg-slate-200 cursor-pointer"
                            title="Clear column selection"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-white border border-slate-200/80 text-slate-600">
                        {selectedInCol}/{allInCol.length}
                      </span>
                      <GripVertical className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                  </div>
                </div>

                {/* Sub-categories separated by thin crisp horizontal lines */}
                <div className="flex flex-col divide-y divide-slate-200/70">
                  {SUB_CATEGORIES.map((sub) => {
                    if (filters.visibleSubCategories[sub] === false) return null;
                    const items = groups[sub];
                    if (items.length === 0) return null;

                    return (
                      <div key={sub} className="px-2.5 py-2.5 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between px-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            {sub}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {items.length}
                          </span>
                        </div>

                        <div className="flex flex-col divide-y divide-slate-100">
                          {items.map((kpi) => {
                            const status = getEffectiveStatus(
                              kpi.id,
                              kpi.source,
                              statuses
                            );
                            const isSelected = status === 'selected';
                            const isExcluded = status === 'excluded';

                            return (
                              <div
                                key={kpi.id}
                                draggable
                                onDragStart={(e) => {
                                  setDraggedKpiId(kpi.id);
                                  e.dataTransfer.setData('text/kpi-id', kpi.id);
                                  e.dataTransfer.effectAllowed = 'copyMove';
                                  setHoveredFormula(null);
                                }}
                                onDragEnd={() => {
                                  setDraggedKpiId(null);
                                  setTrayDropActive(false);
                                }}
                                onClick={() => handleLeftClick(kpi)}
                                onContextMenu={(e) => handleRightClick(e, kpi)}
                                onMouseEnter={(e) => {
                                  if (preferences.formulaMode === 'hover') {
                                    const rect = (
                                      e.currentTarget as HTMLElement
                                    ).getBoundingClientRect();
                                    setHoveredFormula({
                                      kpi,
                                      x: rect.right,
                                      y: rect.top,
                                    });
                                  }
                                }}
                                onMouseLeave={() => setHoveredFormula(null)}
                                className={`group relative rounded-xl transition-all duration-150 cursor-pointer select-none border ${
                                  preferences.density === 'compact'
                                    ? 'px-2.5 py-1.5 my-0.5'
                                    : 'px-3 py-2 my-0.5'
                                } ${
                                  isSelected
                                    ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950 shadow-[0_1px_4px_rgba(16,185,129,0.08)]'
                                    : isExcluded
                                      ? 'bg-rose-50/35 border-rose-100 text-slate-400 opacity-70'
                                      : 'bg-white border-transparent hover:border-slate-200 hover:bg-slate-50/80 text-slate-800'
                                }`}
                              >
                                <div className="flex items-start gap-2">
                                  <div className="mt-1 flex items-center gap-1 shrink-0">
                                    {renderTypeIcon(kpi.type)}
                                  </div>

                                  <div className="flex-1 min-w-0">
                                    <p
                                      dir="auto"
                                      className={`text-[12.5px] leading-snug font-medium ${
                                        isExcluded
                                          ? 'line-through decoration-rose-500/75 decoration-[1.5px]'
                                          : ''
                                      }`}
                                    >
                                      {kpi.name}
                                    </p>

                                    {preferences.formulaMode === 'inline' &&
                                      kpi.formula && (
                                        <p
                                          dir="auto"
                                          className="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-relaxed"
                                        >
                                          {kpi.formula}
                                        </p>
                                      )}
                                  </div>

                                  {isSelected && (
                                    <span className="mt-0.5 w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-700 flex items-center justify-center shrink-0">
                                      <Check className="w-2.5 h-2.5" />
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          </div>
        )}
      </CanvasViewport>

      {/* Selected Drop-Zone Tray (for Drag & Drop selection + ordering; in Split View, Page 3 right column is the drop target) */}
      {!preferences.presentationMode &&
        !compactWidth &&
        preferences.showSelectedTray !== false && (
        <aside
          onDragOver={(e) => {
            e.preventDefault();
            setTrayDropActive(true);
          }}
          onDragLeave={() => setTrayDropActive(false)}
          onDrop={handleTrayDrop}
          className={`w-full lg:w-[270px] shrink-0 surface-card p-4 flex flex-col gap-3 transition-all self-start lg:sticky lg:top-[76px] max-h-[calc(100vh-100px)] ${
            trayDropActive
              ? 'ring-2 ring-emerald-500 bg-emerald-50/40 border-emerald-300'
              : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Inbox className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Selected New KPIs
                </h3>
                <p className="text-[10px] text-slate-400">
                  Drag cards here or left-click
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
              {selectedSuggestedTray.length}
            </span>
          </div>

          <div
            className={`flex-1 overflow-y-auto flex flex-col gap-1.5 min-h-[140px] rounded-xl p-1.5 transition-colors ${
              trayDropActive
                ? 'bg-emerald-50/70 border border-dashed border-emerald-400'
                : 'bg-slate-50/60 border border-dashed border-slate-200'
            }`}
          >
            {selectedSuggestedTray.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-3 py-8 text-[11px] text-slate-400">
                <span>Drag any Suggested KPI here or left-click to select</span>
              </div>
            ) : (
              selectedSuggestedTray.map((kpi, idx) => (
                <div
                  key={kpi.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggedKpiId(kpi.id);
                    e.dataTransfer.setData('text/kpi-id', kpi.id);
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleTrayItemDrop(kpi.id, e)}
                  className="group p-2 rounded-xl bg-white border border-emerald-200/80 shadow-2xs flex items-start gap-2 cursor-grab active:cursor-grabbing hover:border-emerald-300 transition-all"
                >
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-md shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <p
                    dir="auto"
                    className="flex-1 text-[11.5px] text-slate-800 font-medium leading-snug line-clamp-2"
                  >
                    {kpi.name}
                  </p>
                  <button
                    type="button"
                    onClick={() => onRemoveFromSelectedTray(kpi.id)}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer transition-opacity"
                    title="Deselect"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>
      )}

      {/* Floating Visual Equation Card (no Required Data clutter) */}
      {hoveredFormula && (
        <div
          className="fixed z-50 pointer-events-none w-[340px] max-w-[90vw] surface-card p-3.5 animate-soft-pop"
          style={{
            left: Math.min(
              hoveredFormula.x + 12,
              (typeof window !== 'undefined' ? window.innerWidth : 1200) - 360
            ),
            top: Math.min(
              hoveredFormula.y,
              (typeof window !== 'undefined' ? window.innerHeight : 800) - 210
            ),
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {hoveredFormula.kpi.subCategory} · {hoveredFormula.kpi.type}
            </span>
            {hoveredFormula.kpi.groupRank !== null && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                Rank #{hoveredFormula.kpi.groupRank}
              </span>
            )}
          </div>

          <VisualEquation kpi={hoveredFormula.kpi} />
        </div>
      )}
    </div>
  );
};
