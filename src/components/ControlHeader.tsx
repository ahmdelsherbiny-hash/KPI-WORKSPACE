import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Columns3,
  Download,
  Eye,
  EyeOff,
  Filter,
  GitBranch,
  LayoutDashboard,
  LayoutGrid,
  MonitorPlay,
  Redo2,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-react';
import {
  CATEGORY_COLORS,
  DASHBOARD_SIZE_OPTIONS,
  KPI_TYPES,
  SUB_CATEGORIES,
} from '../config';
import { formatDuration } from '../hooks/useSessionTracker';
import type {
  FilterState,
  KpiStatus,
  KpiType,
  PreferencesState,
  SubCategory,
  ViewMode,
} from '../types';

interface ControlHeaderProps {
  sessionName: string;
  userName: string;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onBackToSessions: () => void;
  trackingStatus: 'active' | 'idle';
  activeSeconds: number;
  idleSeconds: number;
  saveStatus: 'saved' | 'saving' | 'error';
  mode: 'live' | 'demo';
  onManualSave: () => void;
  onExportExcel: () => void;
  categories: string[];
  filters: FilterState;
  onFiltersChange: (next: FilterState) => void;
  onBulkCategoryStatus: (category: string, status: KpiStatus) => void;
  onBulkSubCategoryStatus: (sub: SubCategory, status: KpiStatus) => void;
  onBulkVisibleStatus: (status: KpiStatus) => void;
  preferences: PreferencesState;
  onPreferencesChange: (next: PreferencesState) => void;
  selectedCount: number;
  excludedCount: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export const ControlHeader: React.FC<ControlHeaderProps> = ({
  sessionName,
  userName,
  viewMode,
  onViewModeChange,
  onBackToSessions,
  trackingStatus,
  activeSeconds,
  idleSeconds,
  saveStatus,
  mode,
  onManualSave,
  onExportExcel,
  categories,
  filters,
  onFiltersChange,
  onBulkCategoryStatus,
  onBulkSubCategoryStatus,
  onBulkVisibleStatus,
  preferences,
  onPreferencesChange,
  selectedCount,
  excludedCount,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}) => {
  const [openMenu, setOpenMenu] = useState<'filter' | 'prefs' | null>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        menuWrapRef.current &&
        !menuWrapRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleCategory = (cat: string) => {
    onFiltersChange({
      ...filters,
      visibleCategories: {
        ...filters.visibleCategories,
        [cat]: !filters.visibleCategories[cat],
      },
    });
  };

  const toggleSubCategory = (sub: SubCategory) => {
    onFiltersChange({
      ...filters,
      visibleSubCategories: {
        ...filters.visibleSubCategories,
        [sub]: !filters.visibleSubCategories[sub],
      },
    });
  };

  const toggleType = (typ: KpiType) => {
    onFiltersChange({
      ...filters,
      visibleTypes: {
        ...filters.visibleTypes,
        [typ]: !filters.visibleTypes[typ],
      },
    });
  };

  const setAllCategories = (visible: boolean) => {
    const next: Record<string, boolean> = {};
    categories.forEach((c) => {
      next[c] = visible;
    });
    onFiltersChange({ ...filters, visibleCategories: next });
  };

  const activeFilterCount =
    categories.filter((c) => !filters.visibleCategories[c]).length +
    SUB_CATEGORIES.filter((s) => !filters.visibleSubCategories[s]).length +
    KPI_TYPES.filter((t) => !filters.visibleTypes[t]).length +
    (filters.searchQuery.trim() ? 1 : 0);

  return (
    <header className="sticky top-0 z-40 w-full bg-white/90 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_12px_rgba(15,23,42,0.03)]">
      <div className="max-w-[1800px] mx-auto px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Navigation & Session Context */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToSessions}
            className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
            title="Back to Sessions"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold text-slate-900 truncate max-w-[200px] sm:max-w-[260px]">
                {sessionName}
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700">
                {userName}
              </span>
            </div>
            <div className="flex items-center gap-2.5 text-[11px] text-slate-500 mt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    trackingStatus === 'active'
                      ? 'bg-emerald-500 animate-pulse'
                      : 'bg-amber-400'
                  }`}
                />
                {trackingStatus === 'active' ? (
                  <span>Active · {formatDuration(activeSeconds)}</span>
                ) : (
                  <span className="text-amber-700 font-medium">
                    Idle (paused) · {formatDuration(idleSeconds)}
                  </span>
                )}
              </span>
              <span>·</span>
              <span className="text-emerald-700 font-medium">
                {selectedCount} selected
              </span>
              {excludedCount > 0 && (
                <>
                  <span>·</span>
                  <span className="text-rose-600">{excludedCount} excluded</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Center: View Switcher (Workspace -> Linking Map -> Split -> Dashboard) */}
        <div className="flex items-center p-1 rounded-2xl bg-slate-100/90 border border-slate-200/70">
          <button
            type="button"
            onClick={() => onViewModeChange('columns')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
              viewMode === 'columns'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
            <span>Workspace</span>
          </button>

          <button
            type="button"
            onClick={() => onViewModeChange('linking')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
              viewMode === 'linking'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>Linking Map</span>
          </button>

          <button
            type="button"
            onClick={() => onViewModeChange('split')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
              viewMode === 'split'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Split (2 + 3)</span>
          </button>

          <button
            type="button"
            onClick={() => onViewModeChange('dashboard')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
              viewMode === 'dashboard'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Dashboard (4)</span>
          </button>
        </div>

        {/* Right: Undo/Redo, Filter, Preferences, Save, Export */}
        <div ref={menuWrapRef} className="relative flex items-center gap-2">
          <div className="hidden sm:flex items-center rounded-xl border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
              title="Redo (Ctrl+Shift+Z / Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {!preferences.presentationMode && (
            <button
              type="button"
              onClick={() =>
                setOpenMenu(openMenu === 'filter' ? null : 'filter')
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                openMenu === 'filter' || activeFilterCount > 0
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filter</span>
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px]">
                  {activeFilterCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'prefs' ? null : 'prefs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
              openMenu === 'prefs' || preferences.presentationMode
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Preferences</span>
          </button>

          <button
            type="button"
            onClick={onManualSave}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            title={mode === 'live' ? 'Synced to Google Sheet' : 'Local preview'}
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {saveStatus === 'saving'
                ? 'Saving...'
                : saveStatus === 'error'
                  ? 'Retry Save'
                  : mode === 'live'
                    ? 'Synced'
                    : 'Save'}
            </span>
          </button>

          <button
            type="button"
            onClick={onExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .xlsx</span>
          </button>

          {/* Filter Popover */}
          {openMenu === 'filter' && (
            <div className="absolute right-0 top-11 w-[420px] max-w-[94vw] surface-card p-4 z-50 animate-soft-pop flex flex-col gap-4 max-h-[82vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Filter & Bulk Selection
                </span>
                <button
                  type="button"
                  onClick={() => setOpenMenu(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filters.searchQuery}
                  onChange={(e) =>
                    onFiltersChange({ ...filters, searchQuery: e.target.value })
                  }
                  placeholder="Search KPI name or equation..."
                  className="w-full pl-8 pr-7 py-1.5 rounded-xl text-xs border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
                {filters.searchQuery && (
                  <button
                    type="button"
                    onClick={() =>
                      onFiltersChange({ ...filters, searchQuery: '' })
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Global Bulk Action for Visible Elements */}
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-600">
                  All visible KPIs:
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onBulkVisibleStatus('selected')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => onBulkVisibleStatus('neutral')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              {/* Sub-categories */}
              <div className="flex flex-col gap-2">
                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Sub-Categories (Show / Hide & Bulk Select)
                </div>
                <div className="flex flex-col gap-1.5">
                  {SUB_CATEGORIES.map((sub) => {
                    const visible = filters.visibleSubCategories[sub];
                    return (
                      <div
                        key={sub}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-xl border border-slate-200/80 bg-white"
                      >
                        <button
                          type="button"
                          onClick={() => toggleSubCategory(sub)}
                          className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer"
                        >
                          {visible ? (
                            <Eye className="w-3.5 h-3.5 text-slate-700" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-slate-300" />
                          )}
                          <span className={visible ? '' : 'text-slate-400 line-through'}>
                            {sub}
                          </span>
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onBulkSubCategoryStatus(sub, 'selected')}
                            className="px-2 py-0.5 rounded-md text-[10px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 cursor-pointer"
                            title={`Select all in ${sub}`}
                          >
                            Select all
                          </button>
                          <button
                            type="button"
                            onClick={() => onBulkSubCategoryStatus(sub, 'neutral')}
                            className="px-2 py-0.5 rounded-md text-[10px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                            title={`Reset all in ${sub}`}
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Categories */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    Categories
                  </span>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setAllCategories(true)}
                      className="text-blue-600 hover:underline cursor-pointer"
                    >
                      Show all
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllCategories(false)}
                      className="text-slate-500 hover:underline cursor-pointer"
                    >
                      Hide all
                    </button>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  {categories.map((cat) => {
                    const visible = filters.visibleCategories[cat];
                    const dotColor = CATEGORY_COLORS[cat] || '#64748B';
                    return (
                      <div
                        key={cat}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-xl border border-slate-200/80 bg-white"
                      >
                        <button
                          type="button"
                          onClick={() => toggleCategory(cat)}
                          className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 truncate cursor-pointer"
                        >
                          {visible ? (
                            <Eye className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                          )}
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span
                            className={`truncate ${
                              visible ? '' : 'text-slate-400 line-through'
                            }`}
                          >
                            {cat}
                          </span>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onBulkCategoryStatus(cat, 'selected')}
                            className="p-1 rounded-md text-emerald-700 bg-emerald-50 hover:bg-emerald-100 cursor-pointer"
                            title={`Select all in ${cat}`}
                          >
                            <CheckCheck className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onBulkCategoryStatus(cat, 'neutral')}
                            className="p-1 rounded-md text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                            title={`Clear selection in ${cat}`}
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Types */}
              <div className="flex flex-col gap-2">
                <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Visualization Type
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {KPI_TYPES.map((t) => {
                    const active = filters.visibleTypes[t];
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleType(t)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-400 border-slate-200'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        <span className="capitalize">{t}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Preferences Popover */}
          {openMenu === 'prefs' && (
            <div className="absolute right-0 top-11 w-[330px] max-w-[92vw] surface-card p-4 z-50 animate-soft-pop flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Preferences
                </span>
                <button
                  type="button"
                  onClick={() => setOpenMenu(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <label className="flex items-center justify-between py-1 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-slate-800">
                    Show Excluded (Red)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Display crossed-out KPIs in columns
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.showExcluded}
                  onChange={(e) =>
                    onPreferencesChange({
                      ...preferences,
                      showExcluded: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-slate-900 cursor-pointer"
                />
              </label>

              <div className="flex items-center justify-between py-1">
                <div>
                  <div className="text-xs font-medium text-slate-800">
                    Equation Preview
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Hover popup or inline text
                  </div>
                </div>
                <div className="flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      onPreferencesChange({
                        ...preferences,
                        formulaMode: 'hover',
                      })
                    }
                    className={`px-2 py-1 rounded-md cursor-pointer ${
                      preferences.formulaMode === 'hover'
                        ? 'bg-white text-slate-900 shadow-2xs font-medium'
                        : 'text-slate-500'
                    }`}
                  >
                    Hover
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onPreferencesChange({
                        ...preferences,
                        formulaMode: 'inline',
                      })
                    }
                    className={`px-2 py-1 rounded-md cursor-pointer ${
                      preferences.formulaMode === 'inline'
                        ? 'bg-white text-slate-900 shadow-2xs font-medium'
                        : 'text-slate-500'
                    }`}
                  >
                    Inline
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between py-1">
                <div>
                  <div className="text-xs font-medium text-slate-800">
                    Card Density
                  </div>
                </div>
                <div className="flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      onPreferencesChange({
                        ...preferences,
                        density: 'comfortable',
                      })
                    }
                    className={`px-2 py-1 rounded-md cursor-pointer ${
                      preferences.density === 'comfortable'
                        ? 'bg-white text-slate-900 shadow-2xs font-medium'
                        : 'text-slate-500'
                    }`}
                  >
                    Comfortable
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onPreferencesChange({
                        ...preferences,
                        density: 'compact',
                      })
                    }
                    className={`px-2 py-1 rounded-md cursor-pointer ${
                      preferences.density === 'compact'
                        ? 'bg-white text-slate-900 shadow-2xs font-medium'
                        : 'text-slate-500'
                    }`}
                  >
                    Compact
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2 py-1 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-medium text-slate-800">
                    Linking Lines (Page 3)
                  </div>
                  <div className="flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        onPreferencesChange({
                          ...preferences,
                          linkVisibility: 'hidden',
                          inactiveLinkOpacity: 0,
                        })
                      }
                      className={`px-2 py-1 rounded-md cursor-pointer ${
                        preferences.linkVisibility === 'hidden'
                          ? 'bg-white text-slate-900 shadow-2xs font-medium'
                          : 'text-slate-500'
                      }`}
                    >
                      Hidden
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onPreferencesChange({
                          ...preferences,
                          linkVisibility: 'spotlight',
                          inactiveLinkOpacity: 0.06,
                        })
                      }
                      className={`px-2 py-1 rounded-md cursor-pointer ${
                        preferences.linkVisibility === 'spotlight'
                          ? 'bg-white text-slate-900 shadow-2xs font-medium'
                          : 'text-slate-500'
                      }`}
                    >
                      Spotlight
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onPreferencesChange({
                          ...preferences,
                          linkVisibility: 'subtle',
                          inactiveLinkOpacity: 0.22,
                        })
                      }
                      className={`px-2 py-1 rounded-md cursor-pointer ${
                        preferences.linkVisibility === 'subtle'
                          ? 'bg-white text-slate-900 shadow-2xs font-medium'
                          : 'text-slate-500'
                      }`}
                    >
                      Show All
                    </button>
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 text-[11px] text-slate-500">
                  <span>Inactive Lines Opacity</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(
                        (preferences.inactiveLinkOpacity ??
                          (preferences.linkVisibility === 'hidden'
                            ? 0
                            : preferences.linkVisibility === 'subtle'
                              ? 0.22
                              : 0.06)) * 100
                      )}
                      onChange={(e) => {
                        const val = Number(e.target.value) / 100;
                        onPreferencesChange({
                          ...preferences,
                          inactiveLinkOpacity: val,
                          linkVisibility:
                            val === 0
                              ? 'hidden'
                              : val > 0.12
                                ? 'subtle'
                                : 'spotlight',
                        });
                      }}
                      className="w-24 accent-slate-900 cursor-pointer"
                    />
                    <span className="w-9 text-right font-medium text-slate-700">
                      {Math.round(
                        (preferences.inactiveLinkOpacity ??
                          (preferences.linkVisibility === 'hidden'
                            ? 0
                            : preferences.linkVisibility === 'subtle'
                              ? 0.22
                              : 0.06)) * 100
                      )}
                      %
                    </span>
                  </div>
                </label>

                <label className="flex items-center justify-between gap-3 text-[11px] text-slate-500">
                  <span>Dots Opacity</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round((preferences.dotsOpacity ?? 0.26) * 100)}
                      onChange={(e) =>
                        onPreferencesChange({
                          ...preferences,
                          dotsOpacity: Number(e.target.value) / 100,
                        })
                      }
                      className="w-24 accent-slate-900 cursor-pointer"
                    />
                    <span className="w-9 text-right font-medium text-slate-700">
                      {Math.round((preferences.dotsOpacity ?? 0.26) * 100)}%
                    </span>
                  </div>
                </label>
              </div>

              <label className="flex items-center justify-between py-1 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-slate-800">
                    Show Selected KPIs Sidebar
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Right basket panel in Workspace (Page 2)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.showSelectedTray !== false}
                  onChange={(e) =>
                    onPreferencesChange({
                      ...preferences,
                      showSelectedTray: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-slate-900 cursor-pointer"
                />
              </label>

              {/* Dashboard Canvas Area Size (Compact Dropdown) */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="text-xs font-medium text-slate-800">
                  Dashboard Canvas (Page 4)
                </span>
                <select
                  value={preferences.dashboardSize || 'template'}
                  onChange={(e) =>
                    onPreferencesChange({
                      ...preferences,
                      dashboardSize: e.target.value as PreferencesState['dashboardSize'],
                    })
                  }
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-slate-200 bg-slate-50 hover:bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 cursor-pointer"
                >
                  {DASHBOARD_SIZE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center justify-between pt-2 border-t border-slate-100 cursor-pointer">
                <div className="flex items-center gap-2">
                  <MonitorPlay className="w-4 h-4 text-slate-700" />
                  <div>
                    <div className="text-xs font-medium text-slate-800">
                      Manager Presentation Mode
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Clean distraction-free review view
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.presentationMode}
                  onChange={(e) =>
                    onPreferencesChange({
                      ...preferences,
                      presentationMode: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-slate-900 cursor-pointer"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
