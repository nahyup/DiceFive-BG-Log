import { useState } from 'react';
import { TrendingUp, Clock, Gamepad2 } from 'lucide-react';
import type { MonthlyBucket, SessionGroup } from '../../lib/statsUtils';

interface MonthlyTrendChartProps {
  data: MonthlyBucket[];
  showGroupStack: boolean;
}

const GROUP_SERIES: { key: SessionGroup; label: string; color: string; dotClass: string }[] = [
  { key: 'Couple', label: 'Couple', color: '#f43f5e', dotClass: 'bg-rose-500' },
  { key: 'Family', label: 'Family', color: '#10b981', dotClass: 'bg-emerald-500' },
  { key: 'Friend', label: 'Friend', color: '#3b82f6', dotClass: 'bg-blue-500' },
  { key: 'Mixed', label: 'Mixed', color: '#8b5cf6', dotClass: 'bg-violet-500' },
];

export function MonthlyTrendChart({ data, showGroupStack }: MonthlyTrendChartProps) {
  const [metric, setMetric] = useState<'plays' | 'hours'>('plays');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="card p-6">
        <div className="flex items-center gap-2 mb-4">
          <TrendingUp className="text-primary-500" size={20} />
          <h3 className="text-lg font-bold font-display">Monthly Activity</h3>
        </div>
        <p className="text-center text-surface-400 py-12 text-sm">No sessions in this period</p>
      </div>
    );
  }

  const values = data.map((d) => (metric === 'plays' ? d.totalPlays : d.totalHours));
  const rawMax = Math.max(...values, 1);
  const yMax = metric === 'plays' ? Math.ceil(rawMax / 5) * 5 || 5 : Math.ceil(rawMax / 10) * 10 || 10;
  const yTicks = [0, Math.round(yMax * 0.25), Math.round(yMax * 0.5), Math.round(yMax * 0.75), yMax];

  const svgWidth = 640;
  const svgHeight = 230;
  const pad = { top: 18, right: 16, bottom: 28, left: 36 };
  const plotW = svgWidth - pad.left - pad.right;
  const plotH = svgHeight - pad.top - pad.bottom;

  const slotW = plotW / data.length;
  const barW = Math.min(36, Math.max(10, slotW * 0.62));

  const activeBucket = hoveredIdx !== null ? data[hoveredIdx] : null;
  const usedGroups = GROUP_SERIES.filter((s) =>
    data.some((d) => (metric === 'plays' ? d.byGroup[s.key] : d.hoursByGroup[s.key]) > 0)
  );

  return (
    <div className="card p-6 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="text-primary-500" size={20} />
          <div>
            <h3 className="text-lg font-bold font-display leading-tight">Monthly Activity</h3>
            <p className="text-xs text-surface-500">
              {metric === 'plays' ? 'Sessions logged per month' : 'Estimated gaming hours per month'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {showGroupStack && usedGroups.length > 1 && (
            <div className="hidden sm:flex items-center gap-3 text-xs text-surface-500">
              {usedGroups.map((g) => (
                <span key={g.key} className="inline-flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-xs ${g.dotClass}`} />
                  {g.label}
                </span>
              ))}
            </div>
          )}

          <div className="flex bg-surface-100 dark:bg-surface-900/60 p-0.5 rounded-lg border border-surface-200 dark:border-surface-700 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMetric('plays')}
              className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 transition-colors ${
                metric === 'plays'
                  ? 'bg-white dark:bg-surface-700 text-primary-600 dark:text-primary-300 shadow-xs'
                  : 'text-surface-500 hover:text-surface-700 dark:hover:text-surface-300'
              }`}
            >
              <Gamepad2 size={12} /> Plays
            </button>
            <button
              type="button"
              onClick={() => setMetric('hours')}
              className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 transition-colors ${
                metric === 'hours'
                  ? 'bg-white dark:bg-surface-700 text-primary-600 dark:text-primary-300 shadow-xs'
                  : 'text-surface-500 hover:text-surface-700 dark:hover:text-surface-300'
              }`}
            >
              <Clock size={12} /> Hours
            </button>
          </div>
        </div>
      </div>

      {/* Interactive SVG Bar Chart */}
      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto min-w-[360px] select-none"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Horizontal grid lines & Y axis */}
          {yTicks.map((tick) => {
            const y = pad.top + plotH - (tick / yMax) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={svgWidth - pad.right}
                  y2={y}
                  className="stroke-surface-200 dark:stroke-surface-700/70"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                  strokeWidth={1}
                />
                <text
                  x={pad.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-surface-400 text-[10px] font-medium"
                >
                  {metric === 'hours' ? `${tick}h` : tick}
                </text>
              </g>
            );
          })}

          {/* Bars */}
          {data.map((bucket, idx) => {
            const totalVal = metric === 'plays' ? bucket.totalPlays : bucket.totalHours;
            const centerX = pad.left + slotW * idx + slotW / 2;
            const barX = centerX - barW / 2;
            const isHovered = hoveredIdx === idx;
            const totalH = (totalVal / yMax) * plotH;

            // Stacked segments
            let currentY = pad.top + plotH;
            const segments = showGroupStack
              ? GROUP_SERIES.map((series) => {
                  const val = metric === 'plays' ? bucket.byGroup[series.key] : bucket.hoursByGroup[series.key];
                  const segH = (val / yMax) * plotH;
                  currentY -= segH;
                  return { key: series.key, color: series.color, y: currentY, h: segH, val };
                }).filter((s) => s.val > 0)
              : [
                  {
                    key: 'all',
                    color: '#3b82f6',
                    y: pad.top + plotH - totalH,
                    h: totalH,
                    val: totalVal,
                  },
                ];

            return (
              <g
                key={bucket.monthKey}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
              >
                {/* Hover highlight column */}
                <rect
                  x={pad.left + slotW * idx + 2}
                  y={pad.top}
                  width={Math.max(slotW - 4, 4)}
                  height={plotH}
                  rx={6}
                  className={isHovered ? 'fill-primary-500/8 dark:fill-primary-400/10' : 'fill-transparent'}
                />

                {/* Stacked bar segments */}
                {segments.map((seg, sIdx) => (
                  <rect
                    key={seg.key}
                    x={barX}
                    y={seg.y}
                    width={barW}
                    height={Math.max(seg.h, 0)}
                    rx={sIdx === segments.length - 1 ? 4 : 0}
                    fill={seg.color}
                    opacity={hoveredIdx === null || isHovered ? 0.92 : 0.45}
                    className="transition-opacity duration-150"
                  />
                ))}

                {/* Value label above bar */}
                {totalVal > 0 && (
                  <text
                    x={centerX}
                    y={pad.top + plotH - totalH - 5}
                    textAnchor="middle"
                    className={`text-[10px] font-bold transition-colors ${
                      isHovered
                        ? 'fill-primary-600 dark:fill-primary-300'
                        : 'fill-surface-500 dark:fill-surface-400'
                    }`}
                  >
                    {metric === 'hours' ? `${totalVal}h` : totalVal}
                  </text>
                )}

                {/* X axis label */}
                <text
                  x={centerX}
                  y={svgHeight - 8}
                  textAnchor="middle"
                  className={`text-[10px] font-medium ${
                    isHovered
                      ? 'fill-surface-900 dark:fill-white font-bold'
                      : 'fill-surface-500 dark:fill-surface-400'
                  }`}
                >
                  {bucket.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Live Detail Footer Bar */}
      <div className="mt-3 pt-3 border-t border-surface-100 dark:border-surface-700/70 min-h-[38px] flex flex-wrap items-center justify-between gap-2 text-xs">
        {activeBucket ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-surface-900 dark:text-white">{activeBucket.monthKey}</span>
              <span className="px-2 py-0.5 rounded-full bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 font-semibold">
                {activeBucket.totalPlays} plays · {activeBucket.totalHours}h
              </span>
              <span className="text-surface-500">{activeBucket.uniqueGames} unique games</span>
              {showGroupStack && (
                <span className="text-surface-400 hidden sm:inline">
                  (
                  {GROUP_SERIES.filter((s) => activeBucket.byGroup[s.key] > 0)
                    .map((s) => `${s.label} ${activeBucket.byGroup[s.key]}`)
                    .join(' · ')}
                  )
                </span>
              )}
            </div>
            {activeBucket.topGameTitle && (
              <span className="text-surface-500 truncate max-w-[260px]">
                Top: <strong className="text-surface-800 dark:text-surface-200">{activeBucket.topGameTitle}</strong> ({activeBucket.topGamePlays}x)
              </span>
            )}
          </>
        ) : (
          <span className="text-surface-400">
            Hover over a month to inspect group breakdown and top played game.
          </span>
        )}
      </div>
    </div>
  );
}
