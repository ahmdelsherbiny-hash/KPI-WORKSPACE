import React from 'react';
import type { KpiItem } from '../types';
import { parseVisualEquation } from '../utils/visualEquation';

interface VisualEquationProps {
  kpi: KpiItem;
}

export const VisualEquation: React.FC<VisualEquationProps> = ({ kpi }) => {
  const parsed = parseVisualEquation(kpi);

  if (parsed.kind === 'fraction') {
    return (
      <div className="flex flex-col gap-2 py-1">
        {parsed.lhs && (
          <div
            dir="auto"
            className="text-[11px] font-semibold text-slate-500"
          >
            {parsed.lhs} =
          </div>
        )}

        <div className="flex items-center justify-center gap-3 px-1">
          <div className="flex-1 min-w-0 flex flex-col items-center text-center">
            <span
              dir="auto"
              className="text-[12px] font-semibold text-slate-900 leading-snug px-1"
            >
              {parsed.numerator}
            </span>

            <div className="w-full h-[1.5px] bg-slate-800 my-1.5 rounded-full" />

            <span
              dir="auto"
              className="text-[12px] font-medium text-slate-700 leading-snug px-1"
            >
              {parsed.denominator}
            </span>
          </div>

          {parsed.multiplyBy100 && (
            <span className="shrink-0 text-xs font-semibold text-emerald-700 tracking-tight">
              × 100
            </span>
          )}
        </div>
      </div>
    );
  }

  if (parsed.kind === 'binary') {
    return (
      <div className="flex flex-col gap-1.5 py-1">
        {parsed.lhs && (
          <div
            dir="auto"
            className="text-[11px] font-semibold text-slate-500"
          >
            {parsed.lhs} =
          </div>
        )}

        <div className="flex items-center justify-center gap-2.5 text-center px-1">
          <span
            dir="auto"
            className="flex-1 text-[12px] font-semibold text-slate-900 leading-snug"
          >
            {parsed.left}
          </span>

          <span className="text-sm font-bold text-slate-800 shrink-0">
            {parsed.operator}
          </span>

          <span
            dir="auto"
            className="flex-1 text-[12px] font-medium text-slate-700 leading-snug"
          >
            {parsed.right}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 py-0.5">
      {parsed.lhs && (
        <div
          dir="auto"
          className="text-[11px] font-semibold text-slate-500"
        >
          {parsed.lhs}
        </div>
      )}
      <p
        dir="auto"
        className="text-[12px] font-medium text-slate-800 leading-relaxed"
      >
        {parsed.summary}
      </p>
    </div>
  );
};
