export type KpiType = 'card' | 'chart' | 'early warning';

export type SubCategory = 'Current KPIs' | 'P1' | 'P2' | 'Eng. Zain';

export type KpiStatus = 'selected' | 'excluded' | 'neutral';

export type ViewMode = 'columns' | 'split' | 'linking' | 'dashboard';

export type DashboardTemplateId = 'cards' | 'charts' | 'early-warning';

export type DashboardCanvasSize =
  | 'template'
  | 'a4-landscape'
  | 'a4-portrait'
  | 'a3-landscape'
  | 'a3-portrait'
  | 'widescreen';

export interface DashboardWidget {
  widgetId: string;
  kpiId: string;
  template: DashboardTemplateId;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  zIndex: number;
}

export interface DataItem {
  id: string;
  row: number;
  text: string;
  isNewP2?: boolean;
}

export interface KpiItem {
  id: string;
  row: number;
  source: 'current' | 'suggested';
  name: string;
  category: string;
  subCategory: SubCategory;
  type: KpiType;
  formula: string;
  required: string;
  groupRank: number | null;
}

export interface MasterCatalog {
  dataItems: DataItem[];
  currentKpis: KpiItem[];
  suggestedKpis: KpiItem[];
}

export interface CustomLinkDelta {
  added: Record<string, string[]>;
  removed: Record<string, string[]>;
}

export interface PreferencesState {
  showExcluded: boolean;
  formulaMode: 'hover' | 'inline';
  density: 'comfortable' | 'compact';
  linkVisibility: 'hidden' | 'spotlight' | 'subtle';
  inactiveLinkOpacity?: number; // 0 to 1
  dotsOpacity?: number; // 0 to 1
  showSelectedTray?: boolean;
  presentationMode: boolean;
  dashboardSize: DashboardCanvasSize;
}

export interface FilterState {
  visibleCategories: Record<string, boolean>;
  visibleSubCategories: Record<SubCategory, boolean>;
  visibleTypes: Record<KpiType, boolean>;
  searchQuery: string;
}

export type LinkingColumnKey = 'left' | 'mid' | 'right';

export type LinkingOffsets = Record<LinkingColumnKey, { x: number; y: number }>;

export interface SessionStatePayload {
  statuses: Record<string, KpiStatus>;
  selectedOrder: string[];
  categoryOrder: string[];
  customLinks: CustomLinkDelta;
  preferences: PreferencesState;
  typeOverrides?: Record<string, KpiType>;
  dashboardWidgets?: DashboardWidget[];
  linkingOffsets?: LinkingOffsets;
}

export interface SessionRecord {
  sessionId: string;
  sessionName: string;
  createdBy: string;
  lastModifiedBy: string;
  createdAt: string;
  updatedAt: string;
  state: SessionStatePayload;
}

export interface TrackingPayload {
  trackingId: string;
  sessionId: string;
  sessionName: string;
  userName: string;
  startedAt: string;
  lastHeartbeatAt: string;
  endedAt: string;
  activeSeconds: number;
  idleSeconds: number;
  status: 'active' | 'idle' | 'ended';
  deviceInfo: string;
}
