import React from 'react';

export interface PieSlice {
  label: string;
  value: number;
  color: string;
}

interface MiniPieChartProps {
  title: string;
  slices: PieSlice[];
}

export const MiniPieChart: React.FC<MiniPieChartProps> = ({ title, slices }) => {
  const nonZero = slices.filter((s) => s.value > 0);
  const total = nonZero.reduce((acc, s) => acc + s.value, 0);

  const size = 46;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 17;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50/75 border border-slate-200/70 min-w-0">
      <div className="relative shrink-0 w-[46px] h-[46px] flex items-center justify-center">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="7"
          />
          {total > 0 &&
            nonZero.map((slice) => {
              const pct = slice.value / total;
              const dash = pct * circumference;
              const gap = circumference - dash;
              const offset = -cumulativeOffset;
              cumulativeOffset += dash;

              return (
                <circle
                  key={slice.label}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth="7"
                  strokeDasharray={`${dash} ${gap}`}
                  strokeDashoffset={offset}
                  className="transition-all duration-300"
                >
                  <title>{`${slice.label}: ${slice.value}`}</title>
                </circle>
              );
            })}
        </svg>
        <span className="absolute text-[10px] font-bold text-slate-800">
          {total}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate">
          {title}
        </div>
        <div className="mt-1 flex flex-col gap-0.5 max-h-[54px] overflow-y-auto pr-0.5">
          {nonZero.length === 0 ? (
            <span className="text-[10px] text-slate-400">None yet</span>
          ) : (
            nonZero.slice(0, 4).map((slice) => (
              <div
                key={slice.label}
                className="flex items-center justify-between gap-1.5 text-[10px] text-slate-600"
              >
                <span className="inline-flex items-center gap-1 truncate">
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: slice.color }}
                  />
                  <span className="truncate">{slice.label}</span>
                </span>
                <span className="font-semibold text-slate-800 shrink-0">
                  {slice.value}
                </span>
              </div>
            ))
          )}
          {nonZero.length > 4 && (
            <span className="text-[9.5px] text-slate-400">
              +{nonZero.length - 4} more
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
