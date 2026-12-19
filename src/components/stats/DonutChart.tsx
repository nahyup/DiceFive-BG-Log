import { useState } from 'react';

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  sublabel?: string;
  color: string;
}

interface DonutChartProps {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  slices: DonutSlice[];
  centerLabel: string;
}

export function DonutChart({ title, subtitle, icon, slices, centerLabel }: DonutChartProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const nonZero = slices.filter((s) => s.value > 0);
  const total = nonZero.reduce((sum, s) => sum + s.value, 0);

  const size = 156;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const activeSlice = hoveredId ? nonZero.find((s) => s.id === hoveredId) : null;

  const segments = nonZero.reduce<Array<{ slice: DonutSlice; dashLen: number; dashOffset: number; nextStart: number }>>(
    (acc, slice) => {
      const startFraction = acc.length > 0 ? acc[acc.length - 1].nextStart : 0;
      const fraction = total > 0 ? slice.value / total : 0;
      acc.push({
        slice,
        dashLen: Math.max(fraction * circumference - 2, 1),
        dashOffset: -startFraction * circumference,
        nextStart: startFraction + fraction,
      });
      return acc;
    },
    []
  );

  return (
    <div className="card p-6 flex flex-col">
      <div className="flex items-center gap-2 mb-4">
        {icon}
        <div>
          <h3 className="text-base font-bold font-display leading-tight">{title}</h3>
          {subtitle && <p className="text-xs text-surface-500">{subtitle}</p>}
        </div>
      </div>

      {total === 0 ? (
        <p className="text-center text-surface-400 py-10 text-sm">No data yet</p>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5 flex-1">
          <div className="relative shrink-0" style={{ width: size, height: size }}>
            <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90">
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                strokeWidth={strokeWidth}
                className="stroke-surface-100 dark:stroke-surface-700/60"
              />
              {segments.map(({ slice, dashLen, dashOffset }) => {
                const isHovered = hoveredId === slice.id;

                return (
                  <circle
                    key={slice.id}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${dashLen} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    opacity={hoveredId === null || isHovered ? 1 : 0.45}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setHoveredId(slice.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-4">
              <span className="text-2xl font-display font-bold text-surface-900 dark:text-white leading-none">
                {activeSlice ? `${Math.round((activeSlice.value / total) * 100)}%` : total}
              </span>
              <span className="text-[11px] font-medium text-surface-500 mt-1 truncate max-w-[96px]">
                {activeSlice ? activeSlice.label : centerLabel}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            {nonZero.map((slice) => {
              const pct = Math.round((slice.value / total) * 100);
              const isHovered = hoveredId === slice.id;
              return (
                <div
                  key={slice.id}
                  onMouseEnter={() => setHoveredId(slice.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    isHovered ? 'bg-surface-100 dark:bg-surface-700/60' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: slice.color }} />
                    <span className="font-semibold text-surface-800 dark:text-surface-200 truncate">{slice.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-surface-900 dark:text-white">{slice.value}</span>
                    <span className="text-surface-400 w-9 text-right">{pct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
