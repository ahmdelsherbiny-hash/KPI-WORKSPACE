import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ControlHeader } from './components/ControlHeader';
import { PageFourDashboard } from './components/PageFourDashboard';
import { PageOneSession } from './components/PageOneSession';
import { PageThreeLinking } from './components/PageThreeLinking';
import { PageTwoColumns } from './components/PageTwoColumns';
import {
  CANONICAL_CATEGORIES,
  DEFAULT_PREFERENCES,
  KPI_TYPES,
  SUB_CATEGORIES,
} from './config';
import { useSessionTracker } from './hooks/useSessionTracker';
import {
  bootstrapFromSheet,
  getSeedCatalog,
  resolveApiUrl,
  saveSessionToSheet,
} from './services/sheetsApi';
import type {
  FilterState,
  KpiItem,
  KpiStatus,
  MasterCatalog,
  PreferencesState,
  SessionRecord,
  SessionStatePayload,
  SubCategory,
  ViewMode,
} from './types';
import { exportSessionToExcel, getEffectiveStatus } from './utils/exportExcel';
import { buildKpiDataLinks } from './utils/matching';

function createInitialFilters(categories: string[]): FilterState {
  const visibleCategories: Record<string, boolean> = {};
  categories.forEach((c) => {
    visibleCategories[c] = true;
  });
  const visibleSubCategories = {} as Record<SubCategory, boolean>;
  SUB_CATEGORIES.forEach((s) => {
    visibleSubCategories[s] = true;
  });
  const visibleTypes = {} as FilterState['visibleTypes'];
  KPI_TYPES.forEach((t) => {
    visibleTypes[t] = true;
  });
  return {
    visibleCategories,
    visibleSubCategories,
    visibleTypes,
    searchQuery: '',
  };
}

function createEmptySessionState(categories: string[]): SessionStatePayload {
  return {
    statuses: {},
    selectedOrder: [],
    categoryOrder: [...categories],
    customLinks: { added: {}, removed: {} },
    preferences: { ...DEFAULT_PREFERENCES },
    typeOverrides: {},
    dashboardWidgets: [],
  };
}

export function App() {
  const [apiUrl, setApiUrl] = useState<string>(() => resolveApiUrl());
  const [mode, setMode] = useState<'live' | 'demo'>('demo');
  const [connectionError, setConnectionError] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [catalog, setCatalog] = useState<MasterCatalog>(() => getSeedCatalog());
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [userName] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const q = new URLSearchParams(window.location.search).get('user');
      if (q?.trim()) return q.trim();
    }
    return 'Ahmed';
  });

  const [activeSession, setActiveSession] = useState<SessionRecord | null>(
    null
  );
  const activeSessionRef = useRef<SessionRecord | null>(null);
  activeSessionRef.current = activeSession;

  const historyRef = useRef<{
    past: SessionStatePayload[];
    future: SessionStatePayload[];
    lastCoalesceKey: string | null;
    lastCoalesceTime: number;
  }>({
    past: [],
    future: [],
    lastCoalesceKey: null,
    lastCoalesceTime: 0,
  });
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });

  const resetHistory = useCallback(() => {
    historyRef.current = {
      past: [],
      future: [],
      lastCoalesceKey: null,
      lastCoalesceTime: 0,
    };
    setHistoryCounts({ past: 0, future: 0 });
  }, []);
  const [viewMode, setViewMode] = useState<ViewMode>('columns');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>(
    'saved'
  );

  const availableCategories = useMemo(() => {
    const found = new Set<string>(CANONICAL_CATEGORIES);
    catalog.currentKpis.forEach((k) => k.category && found.add(k.category));
    catalog.suggestedKpis.forEach((k) => k.category && found.add(k.category));
    return Array.from(found);
  }, [catalog]);

  const [filters, setFilters] = useState<FilterState>(() =>
    createInitialFilters(CANONICAL_CATEGORIES)
  );

  const loadBootstrap = useCallback(async (targetUrl: string) => {
    setIsLoading(true);
    const res = await bootstrapFromSheet(targetUrl);
    setCatalog(res.catalog);
    setSessions(res.sessions);
    setMode(res.mode);
    setConnectionError(res.error);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadBootstrap(apiUrl);
  }, [apiUrl, loadBootstrap]);

  // Idle detection & Google Sheet session tracking
  const {
    status: trackingStatus,
    activeSeconds,
    idleSeconds,
    notifyActivity,
  } = useSessionTracker({
    apiUrl,
    sessionId: activeSession?.sessionId || null,
    sessionName: activeSession?.sessionName || '',
    userName,
  });

  // Debounced auto-save to Google Sheets on state mutation
  const saveTimerRef = useRef<number | null>(null);
  const persistSession = useCallback(
    async (session: SessionRecord) => {
      setSaveStatus('saving');
      const result = await saveSessionToSheet(apiUrl, session);
      setSaveStatus(result.ok ? 'saved' : 'error');
      setSessions((prev) => {
        const idx = prev.findIndex((s) => s.sessionId === session.sessionId);
        if (idx === -1) return [session, ...prev];
        const copy = [...prev];
        copy[idx] = session;
        return copy;
      });
    },
    [apiUrl]
  );

  const scheduleSave = useCallback(
    (updated: SessionRecord) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      setSaveStatus('saving');
      saveTimerRef.current = window.setTimeout(() => {
        void persistSession(updated);
      }, 700);
    },
    [persistSession]
  );

  const mutateSessionState = useCallback(
    (
      updater: (prev: SessionStatePayload) => SessionStatePayload,
      options?: { coalesceKey?: string }
    ) => {
      const cur = activeSessionRef.current;
      if (!cur) return;
      notifyActivity();

      const nextState = updater(cur.state);
      const now = Date.now();
      const cKey = options?.coalesceKey || null;
      const shouldCoalesce =
        cKey !== null &&
        historyRef.current.lastCoalesceKey === cKey &&
        now - historyRef.current.lastCoalesceTime < 650;

      if (!shouldCoalesce) {
        historyRef.current.past = [
          ...historyRef.current.past.slice(-79),
          cur.state,
        ];
      }
      historyRef.current.future = [];
      historyRef.current.lastCoalesceKey = cKey;
      historyRef.current.lastCoalesceTime = now;
      setHistoryCounts({
        past: historyRef.current.past.length,
        future: 0,
      });

      const updated: SessionRecord = {
        ...cur,
        lastModifiedBy: userName.trim() || cur.lastModifiedBy,
        updatedAt: new Date().toISOString(),
        state: nextState,
      };
      activeSessionRef.current = updated;
      setActiveSession(updated);
      scheduleSave(updated);
    },
    [notifyActivity, scheduleSave, userName]
  );

  const handleUndo = useCallback(() => {
    const cur = activeSessionRef.current;
    if (!cur || historyRef.current.past.length === 0) return;
    notifyActivity();
    const previousState =
      historyRef.current.past[historyRef.current.past.length - 1];
    historyRef.current.past = historyRef.current.past.slice(0, -1);
    historyRef.current.future = [
      cur.state,
      ...historyRef.current.future.slice(0, 79),
    ];
    historyRef.current.lastCoalesceKey = null;
    setHistoryCounts({
      past: historyRef.current.past.length,
      future: historyRef.current.future.length,
    });

    const updated: SessionRecord = {
      ...cur,
      lastModifiedBy: userName.trim() || cur.lastModifiedBy,
      updatedAt: new Date().toISOString(),
      state: previousState,
    };
    activeSessionRef.current = updated;
    setActiveSession(updated);
    scheduleSave(updated);
  }, [notifyActivity, scheduleSave, userName]);

  const handleRedo = useCallback(() => {
    const cur = activeSessionRef.current;
    if (!cur || historyRef.current.future.length === 0) return;
    notifyActivity();
    const [nextState, ...restFuture] = historyRef.current.future;
    historyRef.current.future = restFuture;
    historyRef.current.past = [
      ...historyRef.current.past.slice(-79),
      cur.state,
    ];
    historyRef.current.lastCoalesceKey = null;
    setHistoryCounts({
      past: historyRef.current.past.length,
      future: historyRef.current.future.length,
    });

    const updated: SessionRecord = {
      ...cur,
      lastModifiedBy: userName.trim() || cur.lastModifiedBy,
      updatedAt: new Date().toISOString(),
      state: nextState,
    };
    activeSessionRef.current = updated;
    setActiveSession(updated);
    scheduleSave(updated);
  }, [notifyActivity, scheduleSave, userName]);

  // Global Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!activeSessionRef.current) return;
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable
      ) {
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const typeOverrides = activeSession?.state.typeOverrides || {};

  const effectiveCurrentKpis = useMemo(
    () =>
      catalog.currentKpis.map((k) => ({
        ...k,
        type: typeOverrides[k.id] || k.type,
      })),
    [catalog.currentKpis, typeOverrides]
  );

  const effectiveSuggestedKpis = useMemo(
    () =>
      catalog.suggestedKpis.map((k) => ({
        ...k,
        type: typeOverrides[k.id] || k.type,
      })),
    [catalog.suggestedKpis, typeOverrides]
  );

  const allKpis = useMemo(
    () => [...effectiveCurrentKpis, ...effectiveSuggestedKpis],
    [effectiveCurrentKpis, effectiveSuggestedKpis]
  );

  const orderedCategories = useMemo(() => {
    const customOrder = activeSession?.state.categoryOrder || [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const c of customOrder) {
      if (availableCategories.includes(c) && !seen.has(c)) {
        result.push(c);
        seen.add(c);
      }
    }
    for (const c of availableCategories) {
      if (!seen.has(c)) result.push(c);
    }
    return result;
  }, [activeSession?.state.categoryOrder, availableCategories]);

  // Compute links in real time for Page 3
  const { allDataItems, linksByKpi, linksByData, autoLinksByKpi } = useMemo(
    () =>
      buildKpiDataLinks(
        catalog.dataItems,
        catalog.currentKpis,
        catalog.suggestedKpis,
        activeSession?.state.customLinks || { added: {}, removed: {} }
      ),
    [catalog, activeSession?.state.customLinks]
  );

  const handleCreateSession = (sessionName: string) => {
    const now = new Date().toISOString();
    const next: SessionRecord = {
      sessionId: `ses-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sessionName,
      createdBy: userName.trim() || 'User',
      lastModifiedBy: userName.trim() || 'User',
      createdAt: now,
      updatedAt: now,
      state: createEmptySessionState(availableCategories),
    };
    resetHistory();
    setFilters(createInitialFilters(availableCategories));
    setActiveSession(next);
    setViewMode('columns');
    void persistSession(next);
  };

  const handleLoadSession = (session: SessionRecord) => {
    const hydrated: SessionRecord = {
      ...session,
      state: {
        ...createEmptySessionState(availableCategories),
        ...session.state,
        preferences: {
          ...DEFAULT_PREFERENCES,
          ...(session.state?.preferences || {}),
        },
        customLinks: {
          added: session.state?.customLinks?.added || {},
          removed: session.state?.customLinks?.removed || {},
        },
      },
    };
    resetHistory();
    setFilters(createInitialFilters(availableCategories));
    setActiveSession(hydrated);
    setViewMode('columns');
  };

  const handleDuplicateSession = (session: SessionRecord) => {
    const now = new Date().toISOString();
    const copy: SessionRecord = {
      sessionId: `ses-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sessionName: `${session.sessionName} (Copy)`,
      createdBy: userName.trim() || 'User',
      lastModifiedBy: userName.trim() || 'User',
      createdAt: now,
      updatedAt: now,
      state: JSON.parse(
        JSON.stringify({
          ...createEmptySessionState(availableCategories),
          ...session.state,
        })
      ),
    };
    resetHistory();
    setFilters(createInitialFilters(availableCategories));
    setActiveSession(copy);
    setViewMode('columns');
    void persistSession(copy);
  };

  const handleSetKpiStatus = useCallback(
    (kpi: KpiItem, nextStatus: KpiStatus) => {
      mutateSessionState((prev) => {
        const statuses = { ...prev.statuses, [kpi.id]: nextStatus };
        let selectedOrder = [...prev.selectedOrder];
        if (kpi.source === 'suggested') {
          if (nextStatus === 'selected' && !selectedOrder.includes(kpi.id)) {
            selectedOrder.push(kpi.id);
          } else if (nextStatus !== 'selected') {
            selectedOrder = selectedOrder.filter((id) => id !== kpi.id);
          }
        }
        return { ...prev, statuses, selectedOrder };
      });
    },
    [mutateSessionState]
  );

  const handleAddToSelectedTray = useCallback(
    (kpi: KpiItem) => {
      mutateSessionState((prev) => {
        const statuses = { ...prev.statuses, [kpi.id]: 'selected' as const };
        const selectedOrder = prev.selectedOrder.includes(kpi.id)
          ? prev.selectedOrder
          : [...prev.selectedOrder, kpi.id];
        return { ...prev, statuses, selectedOrder };
      });
    },
    [mutateSessionState]
  );

  const handleRemoveFromSelectedTray = useCallback(
    (kpiId: string) => {
      const kpi = allKpis.find((k) => k.id === kpiId);
      if (!kpi) return;
      handleSetKpiStatus(kpi, kpi.source === 'current' ? 'selected' : 'neutral');
    },
    [allKpis, handleSetKpiStatus]
  );

  const handleBulkBatch = useCallback(
    (predicate: (k: KpiItem) => boolean, nextStatus: KpiStatus) => {
      mutateSessionState((prev) => {
        const statuses = { ...prev.statuses };
        let selectedOrder = [...prev.selectedOrder];
        for (const k of allKpis) {
          if (!predicate(k)) continue;
          statuses[k.id] = nextStatus;
          if (k.source === 'suggested') {
            if (nextStatus === 'selected' && !selectedOrder.includes(k.id)) {
              selectedOrder.push(k.id);
            } else if (nextStatus !== 'selected') {
              selectedOrder = selectedOrder.filter((id) => id !== k.id);
            }
          }
        }
        return { ...prev, statuses, selectedOrder };
      });
    },
    [allKpis, mutateSessionState]
  );

  const handleToggleCustomLink = useCallback(
    (kpiId: string, dataId: string) => {
      mutateSessionState((prev) => {
        const added = { ...prev.customLinks.added };
        const removed = { ...prev.customLinks.removed };
        const autoSet = new Set(autoLinksByKpi[kpiId] || []);
        const addedList = new Set(added[kpiId] || []);
        const removedList = new Set(removed[kpiId] || []);

        const isCurrentlyLinked =
          (autoSet.has(dataId) && !removedList.has(dataId)) ||
          addedList.has(dataId);

        if (isCurrentlyLinked) {
          if (addedList.has(dataId)) {
            addedList.delete(dataId);
          } else {
            removedList.add(dataId);
          }
        } else {
          if (removedList.has(dataId)) {
            removedList.delete(dataId);
          } else {
            addedList.add(dataId);
          }
        }

        added[kpiId] = Array.from(addedList);
        removed[kpiId] = Array.from(removedList);
        return {
          ...prev,
          customLinks: { added, removed },
        };
      });
    },
    [autoLinksByKpi, mutateSessionState]
  );

  const handleDropSuggestedOnPage3 = useCallback(
    (kpiId: string) => {
      const kpi = allKpis.find((k) => k.id === kpiId);
      if (!kpi) return;
      handleAddToSelectedTray(kpi);
    },
    [allKpis, handleAddToSelectedTray]
  );

  const counts = useMemo(() => {
    if (!activeSession) return { selected: 0, excluded: 0 };
    let selected = 0;
    let excluded = 0;
    for (const k of allKpis) {
      const st = getEffectiveStatus(
        k.id,
        k.source,
        activeSession.state.statuses
      );
      if (st === 'selected') selected++;
      else if (st === 'excluded') excluded++;
    }
    return { selected, excluded };
  }, [activeSession, allKpis]);

  if (!activeSession) {
    return (
      <PageOneSession
        apiUrl={apiUrl}
        mode={mode}
        connectionError={connectionError}
        catalog={catalog}
        sessions={sessions}
        isLoading={isLoading}
        userName={userName}
        onCreateSession={handleCreateSession}
        onLoadSession={handleLoadSession}
        onDuplicateSession={handleDuplicateSession}
        onConnectApiUrl={(nextUrl) => setApiUrl(nextUrl)}
        onRefreshSessions={() => void loadBootstrap(apiUrl)}
      />
    );
  }

  const preferences: PreferencesState = activeSession.state.preferences;

  return (
    <div className="min-h-screen bg-[#F9FAFB] flex flex-col">
      <ControlHeader
        sessionName={activeSession.sessionName}
        userName={userName}
        viewMode={viewMode}
        onViewModeChange={(m) => {
          notifyActivity();
          setViewMode(m);
        }}
        onBackToSessions={() => {
          void persistSession(activeSession);
          setActiveSession(null);
        }}
        trackingStatus={trackingStatus}
        activeSeconds={activeSeconds}
        idleSeconds={idleSeconds}
        saveStatus={saveStatus}
        mode={mode}
        onManualSave={() => void persistSession(activeSession)}
        onExportExcel={() => exportSessionToExcel(catalog, activeSession)}
        categories={orderedCategories}
        filters={filters}
        onFiltersChange={(next) => {
          notifyActivity();
          setFilters(next);
        }}
        onBulkCategoryStatus={(cat, st) =>
          handleBulkBatch((k) => k.category === cat, st)
        }
        onBulkSubCategoryStatus={(sub, st) =>
          handleBulkBatch((k) => k.subCategory === sub, st)
        }
        onBulkVisibleStatus={(st) =>
          handleBulkBatch(
            (k) =>
              filters.visibleCategories[k.category] !== false &&
              filters.visibleSubCategories[k.subCategory] !== false &&
              filters.visibleTypes[k.type] !== false,
            st
          )
        }
        preferences={preferences}
        onPreferencesChange={(nextPrefs) =>
          mutateSessionState((prev) => ({ ...prev, preferences: nextPrefs }))
        }
        selectedCount={counts.selected}
        excludedCount={counts.excluded}
        canUndo={historyCounts.past > 0}
        canRedo={historyCounts.future > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />

      <main className="flex-1 w-full max-w-[1920px] mx-auto animate-fade-slide">
        {viewMode === 'columns' && (
          <PageTwoColumns
            categories={orderedCategories}
            allKpis={allKpis}
            statuses={activeSession.state.statuses}
            selectedOrder={activeSession.state.selectedOrder}
            filters={filters}
            preferences={preferences}
            onSetKpiStatus={handleSetKpiStatus}
            onReorderColumns={(nextOrder) =>
              mutateSessionState((prev) => ({
                ...prev,
                categoryOrder: nextOrder,
              }))
            }
            onAddToSelectedTray={handleAddToSelectedTray}
            onReorderSelectedTray={(nextOrder) =>
              mutateSessionState((prev) => ({
                ...prev,
                selectedOrder: nextOrder,
              }))
            }
            onRemoveFromSelectedTray={handleRemoveFromSelectedTray}
            onBulkColumnStatus={(cat, st) =>
              handleBulkBatch((k) => k.category === cat, st)
            }
          />
        )}

        {viewMode === 'linking' && (
          <PageThreeLinking
            currentKpis={effectiveCurrentKpis}
            suggestedKpis={effectiveSuggestedKpis}
            allDataItems={allDataItems}
            statuses={activeSession.state.statuses}
            selectedOrder={activeSession.state.selectedOrder}
            linksByKpi={linksByKpi}
            linksByData={linksByData}
            filters={filters}
            preferences={preferences}
            offsets={activeSession.state.linkingOffsets}
            onOffsetsChange={(linkingOffsets) =>
              mutateSessionState(
                (prev) => ({
                  ...prev,
                  linkingOffsets,
                }),
                { coalesceKey: 'linking-offsets' }
              )
            }
            onToggleCustomLink={handleToggleCustomLink}
            onDropSuggestedKpi={handleDropSuggestedOnPage3}
          />
        )}

        {viewMode === 'dashboard' && (
          <PageFourDashboard
            allKpis={allKpis}
            statuses={activeSession.state.statuses}
            typeOverrides={typeOverrides}
            widgets={activeSession.state.dashboardWidgets || []}
            preferences={preferences}
            onChangeKpiType={(kpiId, nextType) =>
              mutateSessionState((prev) => ({
                ...prev,
                typeOverrides: {
                  ...(prev.typeOverrides || {}),
                  [kpiId]: nextType,
                },
              }))
            }
            onWidgetsChange={(nextWidgets) => {
              const prevCount =
                activeSessionRef.current?.state.dashboardWidgets?.length ?? 0;
              mutateSessionState(
                (prev) => ({
                  ...prev,
                  dashboardWidgets: nextWidgets,
                }),
                prevCount === nextWidgets.length
                  ? { coalesceKey: 'widget-drag' }
                  : undefined
              );
            }}
            onChangeDashboardSize={(dashboardSize) =>
              mutateSessionState((prev) => ({
                ...prev,
                preferences: {
                  ...prev.preferences,
                  dashboardSize,
                },
              }))
            }
          />
        )}

        {viewMode === 'split' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2 items-start">
            <div className="xl:col-span-6 border-b xl:border-b-0 xl:border-r border-slate-200/70">
              <PageTwoColumns
                categories={orderedCategories}
                allKpis={allKpis}
                statuses={activeSession.state.statuses}
                selectedOrder={activeSession.state.selectedOrder}
                filters={filters}
                preferences={preferences}
                compactWidth
                onSetKpiStatus={handleSetKpiStatus}
                onReorderColumns={(nextOrder) =>
                  mutateSessionState((prev) => ({
                    ...prev,
                    categoryOrder: nextOrder,
                  }))
                }
                onAddToSelectedTray={handleAddToSelectedTray}
                onReorderSelectedTray={(nextOrder) =>
                  mutateSessionState((prev) => ({
                    ...prev,
                    selectedOrder: nextOrder,
                  }))
                }
                onRemoveFromSelectedTray={handleRemoveFromSelectedTray}
                onBulkColumnStatus={(cat, st) =>
                  handleBulkBatch((k) => k.category === cat, st)
                }
              />
            </div>
            <div className="xl:col-span-6">
              <PageThreeLinking
                currentKpis={effectiveCurrentKpis}
                suggestedKpis={effectiveSuggestedKpis}
                allDataItems={allDataItems}
                statuses={activeSession.state.statuses}
                selectedOrder={activeSession.state.selectedOrder}
                linksByKpi={linksByKpi}
                linksByData={linksByData}
                filters={filters}
                preferences={preferences}
                compactWidth
                offsets={activeSession.state.linkingOffsets}
                onOffsetsChange={(linkingOffsets) =>
                  mutateSessionState(
                    (prev) => ({
                      ...prev,
                      linkingOffsets,
                    }),
                    { coalesceKey: 'linking-offsets' }
                  )
                }
                onToggleCustomLink={handleToggleCustomLink}
                onDropSuggestedKpi={handleDropSuggestedOnPage3}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
