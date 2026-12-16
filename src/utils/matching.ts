import type { CustomLinkDelta, DataItem, KpiItem } from '../types';

/**
 * Normalizes Arabic & English strings for resilient matching across Sheet1 columns.
 */
export function normalizeText(input: string): string {
  return (input || '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[()[\]{}؟?.,:;/\\\-_+*!&'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function tokenize(norm: string): string[] {
  const stopWords = new Set([
    'من',
    'في',
    'على',
    'الي',
    'عن',
    'مع',
    'هل',
    'تم',
    'ما',
    'ان',
    'او',
    'حتى',
    'حاله',
    'كل',
    'هذه',
    'هذا',
    'التي',
    'الذي',
    'للمشروع',
    'بالمشروع',
    'المشروع',
  ]);
  return norm
    .split(' ')
    .filter((w) => w.length >= 2 && !stopWords.has(w));
}

function scoreMatch(partNorm: string, dataNorm: string): number {
  if (!partNorm || !dataNorm) return 0;
  if (partNorm === dataNorm) return 1.0;
  if (partNorm.length >= 6 && dataNorm.includes(partNorm)) return 0.92;
  if (dataNorm.length >= 6 && partNorm.includes(dataNorm)) return 0.88;

  const partTokens = tokenize(partNorm);
  const dataTokens = tokenize(dataNorm);
  if (partTokens.length === 0 || dataTokens.length === 0) return 0;

  const dataSet = new Set(dataTokens);
  let overlap = 0;
  for (const t of partTokens) {
    if (dataSet.has(t)) overlap++;
  }
  const precision = overlap / partTokens.length;
  const recall = overlap / dataTokens.length;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  return overlap >= 2 ? f1 : 0;
}

const CODE_REF_REGEX = /\(([A-J])\)/g;

export interface LinkComputationResult {
  allDataItems: DataItem[];
  linksByKpi: Record<string, string[]>; // kpiId -> dataIds[]
  linksByData: Record<string, string[]>; // dataId -> kpiIds[]
  autoLinksByKpi: Record<string, string[]>;
}

export function buildKpiDataLinks(
  baseDataItems: DataItem[],
  currentKpis: KpiItem[],
  suggestedKpis: KpiItem[],
  customLinks: CustomLinkDelta
): LinkComputationResult {
  const normalizedData = baseDataItems.map((d) => ({
    item: d,
    norm: normalizeText(d.text),
  }));

  // Map letter codes like (A), (B), (C)... to their Current KPI formula/data
  const codeToKpi = new Map<string, KpiItem>();
  for (const kpi of currentKpis) {
    const matches = [...kpi.name.matchAll(CODE_REF_REGEX)];
    if (matches.length === 1 && !kpi.name.includes('/')) {
      codeToKpi.set(matches[0][1], kpi);
    }
  }

  const extraP2DataMap = new Map<string, DataItem>();
  const autoLinksByKpi: Record<string, string[]> = {};

  const matchPartsToData = (rawText: string, allowCreateNewP2: boolean): string[] => {
    const cleaned = (rawText || '').trim();
    if (!cleaned || cleaned === '-' || cleaned === 'equation') return [];

    const parts = cleaned
      .split(/\/|\n+/)
      .map((p) => p.trim())
      .filter((p) => p && p !== '-');

    const matchedIds = new Set<string>();

    for (const part of parts) {
      // Check if part references another base KPI code like (A), (C), (F)
      const codeRefs = [...part.matchAll(CODE_REF_REGEX)].map((m) => m[1]);
      if (codeRefs.length > 0 && part.length < 75) {
        let resolvedFromRef = false;
        for (const code of codeRefs) {
          const refKpi = codeToKpi.get(code);
          if (refKpi && autoLinksByKpi[refKpi.id]) {
            for (const dId of autoLinksByKpi[refKpi.id]) {
              matchedIds.add(dId);
              resolvedFromRef = true;
            }
          }
        }
        if (resolvedFromRef) continue;
      }

      const partNorm = normalizeText(part);
      if (partNorm.length < 3) continue;

      let bestScore = 0;
      const topCandidates: { id: string; score: number }[] = [];

      for (const candidate of normalizedData) {
        const s = scoreMatch(partNorm, candidate.norm);
        if (s > bestScore) bestScore = s;
        if (s >= 0.56) {
          topCandidates.push({ id: candidate.item.id, score: s });
        }
      }

      if (topCandidates.length > 0) {
        topCandidates.sort((a, b) => b.score - a.score);
        // Take strong match(es)
        const threshold = Math.max(0.56, bestScore - 0.08);
        for (const c of topCandidates.slice(0, 2)) {
          if (c.score >= threshold) matchedIds.add(c.id);
        }
      } else if (allowCreateNewP2 && part.length >= 8) {
        const key = partNorm;
        let p2Item = extraP2DataMap.get(key);
        if (!p2Item) {
          p2Item = {
            id: `p2data-${extraP2DataMap.size + 1}`,
            row: 1000 + extraP2DataMap.size + 1,
            text: part,
            isNewP2: true,
          };
          extraP2DataMap.set(key, p2Item);
        }
        matchedIds.add(p2Item.id);
      }
    }

    return Array.from(matchedIds);
  };

  // Pass 1: Current KPIs that don't reference other codes first
  for (const kpi of currentKpis) {
    if (!kpi.formula.includes('/')) {
      autoLinksByKpi[kpi.id] = matchPartsToData(kpi.formula, false);
    }
  }
  // Pass 2: Composite Current KPIs (B/A, D/C, etc.)
  for (const kpi of currentKpis) {
    if (kpi.formula.includes('/')) {
      autoLinksByKpi[kpi.id] = matchPartsToData(kpi.formula, false);
    }
  }
  // Pass 3: Suggested KPIs (Eng. Zain, P1, P2)
  for (const kpi of suggestedKpis) {
    autoLinksByKpi[kpi.id] = matchPartsToData(
      kpi.required,
      kpi.subCategory === 'P2'
    );
  }

  const allDataItems = [...baseDataItems, ...Array.from(extraP2DataMap.values())];
  const linksByKpi: Record<string, string[]> = {};
  const linksByData: Record<string, string[]> = {};

  for (const kpi of [...currentKpis, ...suggestedKpis]) {
    const base = new Set(autoLinksByKpi[kpi.id] || []);
    for (const removedId of customLinks.removed[kpi.id] || []) {
      base.delete(removedId);
    }
    for (const addedId of customLinks.added[kpi.id] || []) {
      base.add(addedId);
    }
    const list = Array.from(base);
    linksByKpi[kpi.id] = list;
    for (const dataId of list) {
      if (!linksByData[dataId]) linksByData[dataId] = [];
      linksByData[dataId].push(kpi.id);
    }
  }

  return {
    allDataItems,
    linksByKpi,
    linksByData,
    autoLinksByKpi,
  };
}
