import type {
  DashboardCanvasSize,
  KpiType,
  PreferencesState,
  SubCategory,
} from './types';

/**
 * Paste your deployed Google Apps Script Web App URL below before publishing
 * (e.g. 'https://script.google.com/macros/s/AKfycb.../exec')
 * so every device automatically connects to your Google Sheet with zero setup.
 * You can also override it via `?api=YOUR_URL` in the browser address bar.
 */
export const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbz0YJGDe_E4Z2xbdxfhCSli80Q1tpiAH71cNrCrNLd-tcvSdSmJqL5q4xnC-_U1RkFC/exec';

export const IDLE_TIMEOUT_MS = 60_000; // 1 minute idle threshold
export const HEARTBEAT_INTERVAL_MS = 15_000; // Sync active tracking every 15s

export const CANONICAL_CATEGORIES: string[] = [
  'Finance & Cash Flow',
  'Time & Progress',
  'Contracts & Processes',
  'Resources & Assets',
  'Risks & Decisions',
  'Business Development',
  'Quality, Safety & Sustainability',
];

export const SUB_CATEGORIES: SubCategory[] = [
  'Current KPIs',
  'P1',
  'P2',
  'Eng. Zain',
];

export const KPI_TYPES: KpiType[] = ['card', 'chart', 'early warning'];

export const CATEGORY_COLORS: Record<string, string> = {
  'Finance & Cash Flow': '#2563EB',
  'Time & Progress': '#0EA5E9',
  'Contracts & Processes': '#8B5CF6',
  'Resources & Assets': '#F59E0B',
  'Risks & Decisions': '#EF4444',
  'Business Development': '#10B981',
  'Quality, Safety & Sustainability': '#14B8A6',
};

export const TYPE_COLORS: Record<KpiType, string> = {
  card: '#2563EB',
  chart: '#10B981',
  'early warning': '#F59E0B',
};

export const DEFAULT_PREFERENCES: PreferencesState = {
  showExcluded: true,
  formulaMode: 'hover',
  density: 'comfortable',
  linkVisibility: 'spotlight',
  inactiveLinkOpacity: 0.06,
  dotsOpacity: 0.26,
  showSelectedTray: true,
  presentationMode: false,
  dashboardSize: 'template',
};

export const DASHBOARD_SIZE_OPTIONS: {
  id: DashboardCanvasSize;
  label: string;
  dimensionsMm: string;
  aspectRatio: string;
  baseWidth: number;
}[] = [
  {
    id: 'template',
    label: 'Template Auto',
    dimensionsMm: 'Template',
    aspectRatio: '1333 / 745',
    baseWidth: 1120,
  },
  {
    id: 'a4-landscape',
    label: 'A4 Landscape (297×210mm)',
    dimensionsMm: '297 × 210 mm',
    aspectRatio: '297 / 210',
    baseWidth: 1123,
  },
  {
    id: 'a4-portrait',
    label: 'A4 Portrait (210×297mm)',
    dimensionsMm: '210 × 297 mm',
    aspectRatio: '210 / 297',
    baseWidth: 794,
  },
  {
    id: 'a3-landscape',
    label: 'A3 Landscape (420×297mm)',
    dimensionsMm: '420 × 297 mm',
    aspectRatio: '420 / 297',
    baseWidth: 1587,
  },
  {
    id: 'a3-portrait',
    label: 'A3 Portrait (297×420mm)',
    dimensionsMm: '297 × 420 mm',
    aspectRatio: '297 / 420',
    baseWidth: 1123,
  },
  {
    id: 'widescreen',
    label: '16:9 Screen',
    dimensionsMm: '16 : 9',
    aspectRatio: '16 / 9',
    baseWidth: 1200,
  },
];
