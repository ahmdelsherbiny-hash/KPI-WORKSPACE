import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  CreditCard,
  Eye,
  Grid,
  Layers,
  Move,
  Search,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_COLORS,
  DASHBOARD_SIZE_OPTIONS,
  KPI_TYPES,
  TYPE_COLORS,
} from '../config';
import { CanvasViewport } from './CanvasViewport';
import type {
  DashboardCanvasSize,
  DashboardTemplateId,
  DashboardWidget,
  KpiItem,
  KpiStatus,
  KpiType,
  PreferencesState,
} from '../types';
import { getEffectiveStatus } from '../utils/exportExcel';

interface PageFourDashboardProps {
  allKpis: KpiItem[];
  statuses: Record<string, KpiStatus>;
  typeOverrides: Record<string, KpiType>;
  widgets: DashboardWidget[];
  preferences: PreferencesState;
  onChangeKpiType: (kpiId: string, nextType: KpiType) => void;
  onWidgetsChange: (nextWidgets: DashboardWidget[]) => void;
  onChangeDashboardSize: (size: DashboardCanvasSize) => void;
}

const DEFAULT_SIZES: Record<KpiType, { wPct: number; hPct: number }> = {
  card: { wPct: 28, hPct: 19 },
  chart: { wPct: 38, hPct: 26 },
  'early warning': { wPct: 38, hPct: 22 },
};

const TEMPLATE_META: Record<
  DashboardTemplateId,
  { label: string; imagePath: string; aspectRatio: string }
> = {
  cards: {
    label: 'Cards Template',
    imagePath: 'templates/cards.png',
    aspectRatio: '1333 / 745',
  },
  charts: {
    label: 'Charts Template',
    imagePath: 'templates/charts.png',
    aspectRatio: '1327 / 731',
  },
  'early-warning': {
    label: 'Early Warning Template',
    imagePath: 'templates/early-warning.png',
    aspectRatio: '1287 / 722',
  },
};

const TEMPLATE_ORDER: DashboardTemplateId[] = [
  'cards',
  'charts',
  'early-warning',
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export const PageFourDashboard: React.FC<PageFourDashboardProps> = ({
  allKpis,
  statuses,
  typeOverrides,
  widgets,
  preferences,
  onChangeKpiType,
  onWidgetsChange,
  onChangeDashboardSize,
}) => {
  const [activeTemplate, setActiveTemplate] =
    useState<DashboardTemplateId>('cards');
  const [templateOpacity, setTemplateOpacity] = useState<number>(0.15);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [dockSearch, setDockSearch] = useState<string>('');
  const [onlyUnplaced, setOnlyUnplaced] = useState<boolean>(false);
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null);
  const [canvasDropActive, setCanvasDropActive] = useState<boolean>(false);

  const activeSizeId: DashboardCanvasSize =
    preferences.dashboardSize || 'template';
  const sizeConfig =
    DASHBOARD_SIZE_OPTIONS.find((s) => s.id === activeSizeId) ||
    DASHBOARD_SIZE_OPTIONS[0];
  const resolvedAspectRatio =
    activeSizeId === 'template'
      ? TEMPLATE_META[activeTemplate].aspectRatio
      : sizeConfig.aspectRatio;

  // Long-press state for changing KPI type in the dock
  const [pressingId, setPressingId] = useState<string | null>(null);
  const [typePickerKpiId, setTypePickerKpiId] = useState<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const [interaction, setInteraction] = useState<{
    mode: 'move' | 'resize-se' | 'resize-e' | 'resize-s';
    widgetId: string;
    startX: number;
    startY: number;
    orig: DashboardWidget;
  } | null>(null);

  const getEffectiveType = (kpi: KpiItem): KpiType =>
    typeOverrides[kpi.id] || kpi.type;

  const approvedKpis = useMemo(() => {
    const q = dockSearch.trim().toLowerCase();
    return allKpis.filter((k) => {
      if (getEffectiveStatus(k.id, k.source, statuses) !== 'selected') {
        return false;
      }
      if (q) {
        const hay = `${k.name} ${k.category} ${k.subCategory}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allKpis, statuses, dockSearch]);

  const placedKpiIdsOnCurrentTemplate = useMemo(
    () =>
      new Set(
        widgets
          .filter((w) => w.template === activeTemplate)
          .map((w) => w.kpiId)
      ),
    [widgets, activeTemplate]
  );

  const placedKpiIdsAnyTemplate = useMemo(
    () => new Set(widgets.map((w) => w.kpiId)),
    [widgets]
  );

  const groupedByType = useMemo(() => {
    const groups: Record<KpiType, KpiItem[]> = {
      card: [],
      chart: [],
      'early warning': [],
    };
    for (const kpi of approvedKpis) {
      if (onlyUnplaced && placedKpiIdsAnyTemplate.has(kpi.id)) continue;
      const typ = getEffectiveType(kpi);
      groups[typ].push(kpi);
    }
    return groups;
  }, [approvedKpis, onlyUnplaced, placedKpiIdsAnyTemplate, typeOverrides]);

  const kpiMap = useMemo(
    () => new Map(allKpis.map((k) => [k.id, k])),
    [allKpis]
  );

  const activeWidgets = useMemo(
    () =>
      widgets
        .filter((w) => w.template === activeTemplate)
        .sort((a, b) => a.zIndex - b.zIndex),
    [widgets, activeTemplate]
  );

  // Close type picker on outside click
  useEffect(() => {
    if (!typePickerKpiId) return;
    const handleDown = () => setTypePickerKpiId(null);
    window.addEventListener('pointerdown', handleDown);
    return () => window.removeEventListener('pointerdown', handleDown);
  }, [typePickerKpiId]);

  // Smooth move & resize pointer tracking
  useEffect(() => {
    if (!interaction) return;

    const handleMove = (e: PointerEvent) => {
      const box = canvasRef.current?.getBoundingClientRect();
      if (!box || box.width === 0 || box.height === 0) return;

      const dxPct = ((e.clientX - interaction.startX) / box.width) * 100;
      const dyPct = ((e.clientY - interaction.startY) / box.height) * 100;
      const snap = (v: number) => (snapToGrid ? Math.round(v * 2) / 2 : v);

      const next = widgets.map((w) => {
        if (w.widgetId !== interaction.widgetId) return w;
        const orig = interaction.orig;

        if (interaction.mode === 'move') {
          return {
            ...w,
            xPct: clamp(snap(orig.xPct + dxPct), 0, 100 - orig.wPct),
            yPct: clamp(snap(orig.yPct + dyPct), 0, 100 - orig.hPct),
          };
        }

        let wPct = orig.wPct;
        let hPct = orig.hPct;
        if (interaction.mode === 'resize-se' || interaction.mode === 'resize-e') {
          wPct = clamp(snap(orig.wPct + dxPct), 12, 100 - orig.xPct);
        }
        if (interaction.mode === 'resize-se' || interaction.mode === 'resize-s') {
          hPct = clamp(snap(orig.hPct + dyPct), 8, 100 - orig.yPct);
        }
        return { ...w, wPct, hPct };
      });

      onWidgetsChange(next);
    };

    const handleUp = () => setInteraction(null);

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [interaction, widgets, snapToGrid, onWidgetsChange]);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    setPressingId(null);
    pressOriginRef.current = null;
  };

  const handleDockPointerDown = (kpiId: string, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    pressOriginRef.current = { x: e.clientX, y: e.clientY };
    setPressingId(kpiId);
    longPressTimerRef.current = window.setTimeout(() => {
      setPressingId(null);
      setTypePickerKpiId(kpiId);
    }, 450);
  };

  const handleDockPointerMove = (e: React.PointerEvent) => {
    if (!pressOriginRef.current) return;
    const dist = Math.hypot(
      e.clientX - pressOriginRef.current.x,
      e.clientY - pressOriginRef.current.y
    );
    if (dist > 6) {
      clearLongPress();
    }
  };

  const handleCanvasDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setCanvasDropActive(false);
    const kpiId = e.dataTransfer.getData('text/dashboard-kpi-id');
    if (!kpiId) return;
    const kpi = kpiMap.get(kpiId);
    const box = canvasRef.current?.getBoundingClientRect();
    if (!kpi || !box) return;

    const effType = getEffectiveType(kpi);
    const size = DEFAULT_SIZES[effType];
    const rawX = ((e.clientX - box.left) / box.width) * 100 - size.wPct / 2;
    const rawY = ((e.clientY - box.top) / box.height) * 100 - size.hPct / 2;
    const snap = (v: number) => (snapToGrid ? Math.round(v * 2) / 2 : v);

    const maxZ = widgets.reduce((m, w) => Math.max(m, w.zIndex), 0);
    const newWidget: DashboardWidget = {
      widgetId: `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kpiId,
      template: activeTemplate,
      xPct: clamp(snap(rawX), 0, 100 - size.wPct),
      yPct: clamp(snap(rawY), 0, 100 - size.hPct),
      wPct: size.wPct,
      hPct: size.hPct,
      zIndex: maxZ + 1,
    };

    onWidgetsChange([...widgets, newWidget]);
    setSelectedWidgetId(newWidget.widgetId);
  };

  const bringToFront = (widgetId: string) => {
    const target = widgets.find((w) => w.widgetId === widgetId);
    if (!target) return;
    const maxZ = widgets.reduce((m, w) => Math.max(m, w.zIndex), 0);
    if (target.zIndex === maxZ) return;
    onWidgetsChange(
      widgets.map((w) =>
        w.widgetId === widgetId ? { ...w, zIndex: maxZ + 1 } : w
      )
    );
  };

  const removeWidget = (widgetId: string) => {
    onWidgetsChange(widgets.filter((w) => w.widgetId !== widgetId));
    if (selectedWidgetId === widgetId) setSelectedWidgetId(null);
  };

  // Delete / Backspace removes currently selected widget
  useEffect(() => {
    if (!selectedWidgetId || preferences.presentationMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onWidgetsChange(widgets.filter((w) => w.widgetId !== selectedWidgetId));
        setSelectedWidgetId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedWidgetId, widgets, preferences.presentationMode, onWidgetsChange]);

  const renderTypeIcon = (typ: KpiType) => {
    if (typ === 'chart')
      return <BarChart3 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
    if (typ === 'early warning')
      return <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
    return <CreditCard className="w-3.5 h-3.5 text-blue-600 shrink-0" />;
  };

  const renderWidgetPreview = (kpi: KpiItem, effType: KpiType) => {
    if (effType === 'card') {
      return (
        <div className="flex-1 flex items-center justify-between gap-2 px-1 min-h-0">
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] font-semibold text-slate-400">
              KPI Value
            </span>
            <span className="text-base font-bold text-slate-800 tracking-tight truncate">
              $—.—M
            </span>
          </div>
          <div className="w-9 h-9 rounded-full border-[5px] border-blue-500/80 border-t-slate-200 flex items-center justify-center shrink-0">
            <span className="text-[8px] font-bold text-slate-600">%</span>
          </div>
        </div>
      );
    }

    if (effType === 'chart') {
      return (
        <div className="flex-1 flex items-end gap-1.5 pt-1 px-1 min-h-[34px]">
          {[38, 65, 52, 84, 70, 92, 60].map((h, i) => (
            <div
              key={i}
              className="flex-1 rounded-t-md bg-emerald-500/25 border-t-2 border-emerald-500/70 transition-all"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      );
    }

    // early warning
    return (
      <div className="flex-1 flex items-center justify-between gap-2 px-2 py-1 rounded-xl bg-amber-50/70 border border-amber-200/70 min-h-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0 shadow-[0_0_6px_rgba(244,63,94,0.45)]" />
          <span className="text-[10px] font-medium text-slate-600 truncate">
            {kpi.subCategory} · Action Alert
          </span>
        </div>
        <span className="px-1.5 py-0.5 rounded bg-white text-[9px] font-semibold text-amber-800 border border-amber-200 shrink-0">
          Status
        </span>
      </div>
    );
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 px-4 lg:px-6 py-5 min-h-[calc(100vh-70px)]">
      {/* Left Dock: Approved KPIs separated by Type + Long-Press Type Changer */}
      {!preferences.presentationMode && (
        <aside className="w-full lg:w-[320px] shrink-0 surface-card p-4 flex flex-col gap-3 lg:sticky lg:top-[76px] max-h-[calc(100vh-96px)]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-slate-900">
                Approved KPIs by Type
              </h2>
              <p className="text-[10.5px] text-slate-400">
                Hold (long-press) to change type · Drag to canvas
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              {approvedKpis.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={dockSearch}
                onChange={(e) => setDockSearch(e.target.value)}
                placeholder="Search approved..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-xl text-xs border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyUnplaced((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border cursor-pointer transition-colors ${
                onlyUnplaced
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
              title="Show only KPIs not placed on canvas yet"
            >
              Unplaced
            </button>
          </div>

          <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-4">
            {KPI_TYPES.map((typ) => {
              const items = groupedByType[typ];
              const typeColor = TYPE_COLORS[typ];

              return (
                <div key={typ} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
                    <div className="flex items-center gap-1.5">
                      {renderTypeIcon(typ)}
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
                        {typ}
                      </span>
                    </div>
                    <span
                      className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold text-white"
                      style={{ backgroundColor: typeColor }}
                    >
                      {items.length}
                    </span>
                  </div>

                  {items.length === 0 ? (
                    <div className="py-3 text-center text-[11px] text-slate-400">
                      No {typ} KPIs
                    </div>
                  ) : (
                    items.map((kpi) => {
                      const isPressing = pressingId === kpi.id;
                      const showPicker = typePickerKpiId === kpi.id;
                      const placedHere = placedKpiIdsOnCurrentTemplate.has(
                        kpi.id
                      );
                      const effType = getEffectiveType(kpi);

                      return (
                        <div key={kpi.id} className="relative">
                          <div
                            draggable
                            onPointerDown={(e) =>
                              handleDockPointerDown(kpi.id, e)
                            }
                            onPointerMove={handleDockPointerMove}
                            onPointerUp={clearLongPress}
                            onPointerLeave={clearLongPress}
                            onPointerCancel={clearLongPress}
                            onDragStart={(e) => {
                              clearLongPress();
                              e.dataTransfer.setData(
                                'text/dashboard-kpi-id',
                                kpi.id
                              );
                              e.dataTransfer.effectAllowed = 'copy';
                            }}
                            className={`relative overflow-hidden p-2.5 rounded-xl border transition-all cursor-grab active:cursor-grabbing select-none ${
                              placedHere
                                ? 'bg-emerald-50/50 border-emerald-200/90'
                                : 'bg-white border-slate-200/80 hover:border-slate-300 hover:shadow-xs'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p
                                dir="auto"
                                className="text-[11.5px] font-medium text-slate-800 leading-snug flex-1"
                              >
                                {kpi.name}
                              </p>
                              {placedHere && (
                                <span
                                  className="w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5"
                                  title="Placed on this template"
                                >
                                  <Check className="w-2.5 h-2.5" />
                                </span>
                              )}
                            </div>

                            <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{
                                    backgroundColor:
                                      CATEGORY_COLORS[kpi.category] || '#64748B',
                                  }}
                                />
                                <span className="truncate">
                                  {kpi.subCategory} · {kpi.category}
                                </span>
                              </div>
                              {typeOverrides[kpi.id] && (
                                <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 font-medium shrink-0">
                                  Edited
                                </span>
                              )}
                            </div>

                            {/* Long-press fill bar */}
                            <div
                              className={`absolute bottom-0 left-0 h-[3px] bg-blue-500 transition-all ${
                                isPressing
                                  ? 'w-full duration-[450ms] ease-linear'
                                  : 'w-0 duration-100'
                              }`}
                            />
                          </div>

                          {/* Floating Long-Press Type Switcher Popover */}
                          {showPicker && (
                            <div
                              onPointerDown={(e) => e.stopPropagation()}
                              className="absolute left-2 right-2 top-full mt-1 z-50 surface-card p-2 flex items-center justify-between gap-1 animate-soft-pop shadow-lg"
                            >
                              {KPI_TYPES.map((option) => {
                                const active = effType === option;
                                return (
                                  <button
                                    key={option}
                                    type="button"
                                    onClick={() => {
                                      onChangeKpiType(kpi.id, option);
                                      setTypePickerKpiId(null);
                                    }}
                                    className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[10.5px] font-medium capitalize cursor-pointer transition-colors ${
                                      active
                                        ? 'bg-slate-900 text-white'
                                        : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                                    }`}
                                  >
                                    {renderTypeIcon(option)}
                                    <span>{option === 'early warning' ? 'Warning' : option}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })}
          </div>
        </aside>
      )}

      {/* Right Main Area: Template Switcher + Proportional Ghost Canvas */}
      <div className="flex-1 min-w-0 flex flex-col gap-3">
        {/* Canvas Toolbar */}
        <div className="surface-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex p-1 rounded-xl bg-slate-100 border border-slate-200/70">
              {TEMPLATE_ORDER.map((tplId) => {
                const Icon =
                  tplId === 'cards'
                    ? Layers
                    : tplId === 'charts'
                    ? BarChart3
                    : AlertTriangle;
                return (
                  <button
                    key={tplId}
                    type="button"
                    onClick={() => setActiveTemplate(tplId)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                      activeTemplate === tplId
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{TEMPLATE_META[tplId].label}</span>
                  </button>
                );
              })}
            </div>

            <span className="text-xs text-slate-500">
              {activeWidgets.length} placed
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600">
              <Eye className="w-3.5 h-3.5 text-slate-400" />
              <span>Template Ghost</span>
              <input
                type="range"
                min={0}
                max={45}
                value={Math.round(templateOpacity * 100)}
                onChange={(e) =>
                  setTemplateOpacity(Number(e.target.value) / 100)
                }
                className="w-24 accent-slate-900 cursor-pointer"
              />
              <span className="w-8 text-[11px] font-medium text-slate-700">
                {Math.round(templateOpacity * 100)}%
              </span>
            </label>

            <button
              type="button"
              onClick={() => setSnapToGrid((s) => !s)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                snapToGrid
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
              <span>Snap</span>
            </button>

            <select
              value={activeSizeId}
              onChange={(e) =>
                onChangeDashboardSize(e.target.value as DashboardCanvasSize)
              }
              className="px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus:outline-none cursor-pointer"
              title="Dashboard Canvas Display Area"
            >
              {DASHBOARD_SIZE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            {activeWidgets.length > 0 && !preferences.presentationMode && (
              <button
                type="button"
                onClick={() =>
                  onWidgetsChange(
                    widgets.filter((w) => w.template !== activeTemplate)
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 border border-rose-200/70 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Canvas</span>
              </button>
            )}
          </div>
        </div>

        {/* Infinite Draw-Space Dashboard Canvas (12%-300% Zoom + 2D Free Pan + Ghost Underlay) */}
        <CanvasViewport
          className="flex-1 h-[calc(100vh-146px)] min-h-[480px] rounded-2xl border border-slate-200/70"
          initialZoom={0.88}
          resetKey={`${activeTemplate}-${activeSizeId}`}
          dotsOpacity={preferences.dotsOpacity ?? 0.26}
        >
          {() => (
          <div className="p-6">
          <div
            ref={canvasRef}
            onDragOver={(e) => {
              e.preventDefault();
              setCanvasDropActive(true);
            }}
            onDragLeave={() => setCanvasDropActive(false)}
            onDrop={handleCanvasDrop}
            onClick={() => setSelectedWidgetId(null)}
            style={{
              width: `${sizeConfig.baseWidth}px`,
              aspectRatio: resolvedAspectRatio,
              backgroundImage:
                (preferences.dotsOpacity ?? 0.26) > 0
                  ? `radial-gradient(rgba(148,163,184,${preferences.dotsOpacity ?? 0.26}) 1px, transparent 1px)`
                  : 'none',
              backgroundSize: '20px 20px',
            }}
            className={`relative shrink-0 surface-card overflow-hidden transition-[box-shadow,border-color] select-none ${
              canvasDropActive
                ? 'ring-2 ring-emerald-500 border-emerald-400'
                : ''
            }`}
          >
            {/* Ghost Reference Template Image */}
            <img
              src={`${import.meta.env.BASE_URL}${TEMPLATE_META[activeTemplate].imagePath}`}
              alt="Current Dashboard Slot Reference"
              draggable={false}
              style={{ opacity: templateOpacity }}
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none transition-opacity duration-200"
            />

            {activeWidgets.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="px-4 py-2.5 rounded-2xl bg-white/85 backdrop-blur-xs border border-slate-200/80 shadow-xs text-xs text-slate-500">
                  Drag any approved KPI from the left dock onto this canvas to size & position it
                </div>
              </div>
            )}

            {/* Placed Resizable & Draggable Widgets */}
            {activeWidgets.map((widget) => {
              const kpi = kpiMap.get(widget.kpiId);
              if (!kpi) return null;
              const effType = getEffectiveType(kpi);
              const isSelected = selectedWidgetId === widget.widgetId;
              const accent = CATEGORY_COLORS[kpi.category] || '#2563EB';

              return (
                <div
                  key={widget.widgetId}
                  data-no-pan="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedWidgetId(widget.widgetId);
                    bringToFront(widget.widgetId);
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    setSelectedWidgetId(widget.widgetId);
                    bringToFront(widget.widgetId);
                    setInteraction({
                      mode: 'move',
                      widgetId: widget.widgetId,
                      startX: e.clientX,
                      startY: e.clientY,
                      orig: widget,
                    });
                  }}
                  style={{
                    left: `${widget.xPct}%`,
                    top: `${widget.yPct}%`,
                    width: `${widget.wPct}%`,
                    height: `${widget.hPct}%`,
                    zIndex: widget.zIndex,
                  }}
                  className={`group absolute rounded-2xl bg-white/92 backdrop-blur-[2px] border p-2.5 flex flex-col gap-1.5 cursor-move transition-shadow ${
                    isSelected
                      ? 'border-blue-500 ring-2 ring-blue-500/20 shadow-lg'
                      : 'border-slate-200/90 hover:border-slate-300 shadow-[0_4px_16px_-4px_rgba(15,23,42,0.08)]'
                  }`}
                >
                  {/* Top Widget Header */}
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: accent }}
                      />
                      <span className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-400 truncate">
                        {effType} · {kpi.subCategory}
                      </span>
                    </div>

                    {!preferences.presentationMode && (
                      <div
                        className={`flex items-center gap-1 shrink-0 transition-opacity ${
                          isSelected
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100'
                        }`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Move className="w-3 h-3 text-slate-400" />
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            removeWidget(widget.widgetId);
                          }}
                          className="p-0.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Remove from canvas (Delete)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* KPI Title */}
                  <p
                    dir="auto"
                    className="text-[11.5px] font-semibold text-slate-900 leading-snug line-clamp-2"
                  >
                    {kpi.name}
                  </p>

                  {/* Type-specific Executive Preview */}
                  {renderWidgetPreview(kpi, effType)}

                  {/* Size Badge while selected or interacting */}
                  {(isSelected ||
                    interaction?.widgetId === widget.widgetId) && (
                    <span className="absolute -top-5 left-2 px-1.5 py-0.5 rounded-md bg-slate-900 text-white text-[9.5px] font-medium pointer-events-none">
                      {Math.round(widget.wPct)}% × {Math.round(widget.hPct)}%
                    </span>
                  )}

                  {/* Resize Handles (Right, Bottom, Bottom-Right Corner) */}
                  {!preferences.presentationMode && (
                    <>
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setInteraction({
                            mode: 'resize-e',
                            widgetId: widget.widgetId,
                            startX: e.clientX,
                            startY: e.clientY,
                            orig: widget,
                          });
                        }}
                        className="absolute right-0 top-3 bottom-3 w-2 cursor-ew-resize"
                      />
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setInteraction({
                            mode: 'resize-s',
                            widgetId: widget.widgetId,
                            startX: e.clientX,
                            startY: e.clientY,
                            orig: widget,
                          });
                        }}
                        className="absolute left-3 right-3 bottom-0 h-2 cursor-ns-resize"
                      />
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setInteraction({
                            mode: 'resize-se',
                            widgetId: widget.widgetId,
                            startX: e.clientX,
                            startY: e.clientY,
                            orig: widget,
                          });
                        }}
                        title="Drag to resize"
                        className="absolute right-1 bottom-1 w-3.5 h-3.5 rounded-sm bg-slate-200/80 group-hover:bg-blue-500 border border-white cursor-nwse-resize transition-colors"
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>
          </div>
          )}
        </CanvasViewport>
      </div>
    </div>
  );
};
