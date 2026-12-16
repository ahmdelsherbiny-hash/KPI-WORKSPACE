import * as XLSX from 'xlsx';
import type { KpiStatus, MasterCatalog, SessionRecord } from '../types';

export function getEffectiveStatus(
  kpiId: string,
  source: 'current' | 'suggested',
  statuses: Record<string, KpiStatus>
): KpiStatus {
  if (statuses[kpiId]) return statuses[kpiId];
  return source === 'current' ? 'selected' : 'neutral';
}

/**
 * Exports an Excel (.xlsx) file preserving Sheet1's exact A:N layout
 * plus status columns (O: Suggested Status, P: Current KPI Status, Q: Selected Order)
 * so it plugs straight back into Project_KPIs_Ranked.xlsx.
 */
export function exportSessionToExcel(
  catalog: MasterCatalog,
  session: SessionRecord
): void {
  const { statuses, selectedOrder, typeOverrides = {} } = session.state;
  const orderMap = new Map<string, number>();
  selectedOrder.forEach((id, idx) => orderMap.set(id, idx + 1));

  const dataByRow = new Map(catalog.dataItems.map((d) => [d.row, d]));
  const currentByRow = new Map(catalog.currentKpis.map((k) => [k.row, k]));
  const suggestedByRow = new Map(catalog.suggestedKpis.map((k) => [k.row, k]));

  const maxRow = Math.max(
    124,
    ...catalog.dataItems.map((d) => d.row),
    ...catalog.currentKpis.map((k) => k.row),
    ...catalog.suggestedKpis.map((k) => k.row)
  );

  const rows: (string | number | null)[][] = [];

  // Exact Sheet1 A:N headers + Status columns
  rows.push([
    'DATA',
    null,
    'KPI',
    'inputs',
    'type',
    'Category',
    null,
    'Suggested KPI',
    'Category',
    'Required',
    'طريقة الحساب والملاحظات',
    'Priority',
    'type',
    'Group Rank',
    'Suggested Status',
    'Current KPI Status',
    'Selected Order',
  ]);

  for (let r = 2; r <= maxRow; r++) {
    const d = dataByRow.get(r);
    const cur = currentByRow.get(r);
    const sug = suggestedByRow.get(r);

    let sugName: string | null = sug ? sug.name : null;
    let sugReq: string | null = sug ? sug.required : null;
    let sugFormula: string | null = sug ? sug.formula : null;

    // Preserve the exact Sheet1 separator rows at R7 and R64
    if (!sug && r === 7) {
      sugName = 'مؤشرات من البيانات الحالية  (P1)';
      sugReq = 'الأسئلة من العمود A';
      sugFormula = 'طريقه الحساب';
    } else if (!sug && r === 64) {
      sugName = 'مؤشرات تحتاج سؤالًا قصيرًا أو استكمال سؤال قائم  (P2)';
    }

    const sugStatus = sug
      ? formatStatus(getEffectiveStatus(sug.id, 'suggested', statuses))
      : null;
    const curStatus = cur
      ? formatStatus(getEffectiveStatus(cur.id, 'current', statuses))
      : null;
    const selOrder = sug && orderMap.has(sug.id) ? orderMap.get(sug.id)! : null;

    rows.push([
      d ? d.text : null,
      null,
      cur ? cur.name : null,
      cur ? cur.formula : null,
      cur ? (typeOverrides[cur.id] || cur.type) : null,
      cur ? cur.category : null,
      null,
      sugName,
      sug ? sug.category : null,
      sugReq,
      sugFormula,
      sug && sug.subCategory !== 'Eng. Zain' ? sug.subCategory : null,
      sug ? (typeOverrides[sug.id] || sug.type) : null,
      sug && sug.groupRank !== null ? sug.groupRank : null,
      sugStatus,
      curStatus,
      selOrder,
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 40 },
    { wch: 3 },
    { wch: 38 },
    { wch: 42 },
    { wch: 14 },
    { wch: 24 },
    { wch: 3 },
    { wch: 44 },
    { wch: 24 },
    { wch: 42 },
    { wch: 48 },
    { wch: 10 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
    { wch: 18 },
    { wch: 14 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

  const safeTitle = (session.sessionName || 'KPI_Session')
    .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')
    .slice(0, 40);
  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${safeTitle}_${dateTag}.xlsx`);
}

function formatStatus(status: KpiStatus): string {
  if (status === 'selected') return 'Selected';
  if (status === 'excluded') return 'Excluded';
  return 'Neutral';
}
