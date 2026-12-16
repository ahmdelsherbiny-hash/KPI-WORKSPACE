import type { KpiItem } from '../types';

export type ParsedEquation =
  | {
      kind: 'fraction';
      lhs?: string;
      numerator: string;
      denominator: string;
      multiplyBy100: boolean;
    }
  | {
      kind: 'binary';
      lhs?: string;
      left: string;
      operator: '−' | '+' | '×';
      right: string;
    }
  | {
      kind: 'rule';
      lhs?: string;
      summary: string;
    };

function cleanTerm(s: string): string {
  return s
    .replace(/^[:=\-\s]+|[:=.\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPercentageKpi(kpi: KpiItem, text: string): boolean {
  const combined = `${kpi.name} ${text}`;
  return (
    combined.includes('نسبة') ||
    combined.includes('هامش') ||
    combined.includes('كفاءة') ||
    combined.includes('حصة') ||
    combined.includes('100') ||
    combined.includes('%')
  );
}

/**
 * Parses raw Sheet1 Arabic/English formula text into a clean visual math structure
 * (fraction numerator/denominator, binary subtraction/addition, or concise rule).
 */
export function parseVisualEquation(kpi: KpiItem): ParsedEquation {
  const raw = (kpi.formula || '').trim();
  if (!raw || raw.toLowerCase() === 'equation' || raw === '-') {
    return {
      kind: 'rule',
      summary: kpi.subCategory === 'Eng. Zain'
        ? 'تحقق مبكر من حالة المشروع'
        : 'قيمة مباشرة من البيانات',
    };
  }

  // Focus on the first line / first core sentence (strip long Excel caveats)
  const firstLine = raw.split(/\r?\n/)[0].trim();
  const coreSentence =
    firstLine.split(/\.\s+/)[0]?.trim() || firstLine;

  let lhs: string | undefined;
  let expr = coreSentence;

  // Extract LHS if written as "النسبة = ..." or "نسبة التأخر = ..."
  const eqIdx = coreSentence.indexOf('=');
  if (eqIdx > 0 && eqIdx < 45) {
    lhs = cleanTerm(coreSentence.slice(0, eqIdx));
    expr = cleanTerm(coreSentence.slice(eqIdx + 1));
  }

  const multiplyBy100 = isPercentageKpi(kpi, coreSentence);

  // 1. Explicit division with ÷ or / (when not an ambiguous date/or slash inside parens)
  const divSymbol = expr.includes('÷')
    ? '÷'
    : expr.includes(' / ')
      ? ' / '
      : !expr.includes('الربح / الخسارة') &&
          !expr.includes('تعاقديه -معدلة') &&
          expr.includes('/')
        ? '/'
        : null;

  if (divSymbol) {
    const parts = expr.split(divSymbol);
    if (parts.length === 2) {
      const num = cleanTerm(parts[0]);
      const den = cleanTerm(parts[1]);
      if (num && den) {
        return {
          kind: 'fraction',
          lhs,
          numerator: num,
          denominator: den,
          multiplyBy100,
        };
      }
    }
  }

  // 2. Arabic "نقسم A على B"
  const divMatch = expr.match(/نقسم\s+(.+?)\s+على\s+(.+?)(?:[،.]|$)/);
  if (divMatch) {
    return {
      kind: 'fraction',
      lhs,
      numerator: cleanTerm(divMatch[1]),
      denominator: cleanTerm(divMatch[2]),
      multiplyBy100,
    };
  }

  // 3. Arabic "A ناقص B"
  const minusMatch = expr.match(/(.+?)\s+ناقص\s+(.+)/);
  if (minusMatch) {
    return {
      kind: 'binary',
      lhs,
      left: cleanTerm(minusMatch[1]),
      operator: '−',
      right: cleanTerm(minusMatch[2]),
    };
  }

  // 4. Arabic "نطرح X من Y" -> Y − X
  const subFromMatch = expr.match(/نطرح\s+(.+?)\s+من\s+(.+?)(?:\s+للفترة|\s+لكل|\s+في|\s+ثم|[،.]|$)/);
  if (subFromMatch) {
    return {
      kind: 'binary',
      lhs,
      left: cleanTerm(subFromMatch[2]),
      operator: '−',
      right: cleanTerm(subFromMatch[1]),
    };
  }

  // 5. Fallback concise single-sentence rule (without noisy multi-line caveats)
  return {
    kind: 'rule',
    lhs,
    summary: cleanTerm(coreSentence),
  };
}
