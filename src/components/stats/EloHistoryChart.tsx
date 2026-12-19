import { useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import type { Player } from '../../store/useBoardGameStore';
import type { EloHistoryPoint } from '../../lib/statsUtils';

interface EloHistoryChartProps {
  history: EloHistoryPoint[];
  players: Player[];
  rankedPlayerIds: string[];
}

const PALETTE = [
  '#3b82f6', // blue
  '#f43f5e', // rose
  '#10b981', // emerald
  '#f59e0b', // amber
  '#8b5cf6', // violet
  '#06b6d4', // cyan
  '#ec4899', // pink
  '#84cc16', // lime
  '#f97316', // orange
  '#14b8a6', // teal
];

export function EloHistoryChart({ history, players, rankedPlayerIds }: EloHistoryChartProps) {
  const defaultSelected = useMemo(() => rankedPlayerIds.slice(0, 5), [rankedPlayerIds]);
  const [customSelection, setCustomSelection] = useState<string[] | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const visibleIds = useMemo(() => {
    const validSet = new Set(players.map((p) => p.id));
    if (customSelection === null) return defaultSelected;
    const filtered = customSelection.filter((id) => validSet.has(id));
    return filtered.length > 0 ? filtered : defaultSelected;
  }, [customSelection, defaultSelected, players]);

  const colorMap = useMemo(() => {
    const map = new Map<string, string>();
    rankedPlayerIds.forEach((id, i) => {
      map.set(id, PALETTE[i % PALETTE.length]);
    });
    return map;
  }, [rankedPlayerIds]);

  const togglePlayer = (id: string) => {
    setCustomSelection((prev) => {
      const base = prev ?? defaultSelected;
      if (base.includes(id)) {
        return base.length > 1 ? base.filter((x) => x !== id) : base;
      }
      return [...base, id];
    });
  };

  if (history.length < 2 || players.length === 0) {
    return (
      <div className="card p-6">
        <div className="flex items-center gap-2 mb-4">
          <Activity className="text-indigo-500" size={20} />
          <h3 className="text-lg font-bold font-display">ELO Rating Trajectory</h3>
        </div>
        <p className="text-center text-surface-400 py-10 text-sm">Log at least 2 multi-player sessions to track ELO trends.</p>
      </div>
    );
  }

  // Downsample points if history is very long while preserving first & last
  const maxPoints = 90;
  const sampled =
    history.length <= maxPoints
      ? history
      : history.filter((_, i) => i === 0 || i === history.length - 1 || i % Math.ceil(history.length / maxPoints) === 0);

  let minElo = 1150;
  let maxElo = 1250;
  for (const pt of sampled) {
    for (const id of visibleIds) {
      const val = pt.ratings[id];
      if (val !== undefined) {
        if (val < minElo) minElo = val;
        if (val > maxElo) maxElo = val;
      }
    }
  }
  const yMin = Math.floor((minElo - 20) / 50) * 50;
  const yMax = Math.ceil((maxElo + 20) / 50) * 50;
  const yRange = Math.max(yMax - yMin, 100);
  const yTicks = [yMin, Math.round(yMin + yRange * 0.25), Math.round(yMin + yRange * 0.5), Math.round(yMin + yRange * 0.75), yMax];

  const svgW = 680;
  const svgH = 240;
  const pad = { top: 16, right: 20, bottom: 26, left: 44 };
  const plotW = svgW - pad.left - pad.right;
  const plotH = svgH - pad.top - pad.bottom;

  const getX = (idx: number) => pad.left + (idx / Math.max(sampled.length - 1, 1)) * plotW;
  const getY = (val: number) => pad.top + plotH - ((val - yMin) / yRange) * plotH;

  const baseline1200Y = getY(1200);
  const activePoint = hoveredIdx !== null ? sampled[hoveredIdx] : sampled[sampled.length - 1];
  const playerMap = new Map(players.map((p) => [p.id, p]));

  const xLabelIndices = [0, Math.floor(sampled.length / 3), Math.floor((sampled.length * 2) / 3), sampled.length - 1];

  return (
    <div className="card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Activity className="text-indigo-500" size={20} />
          <div>
            <h3 className="text-lg font-bold font-display leading-tight">ELO Rating Trajectory</h3>
            <p className="text-xs text-surface-500">Click players below to compare rating momentum across sessions</p>
          </div>
        </div>
      </div>

      {/* Player filter pills */}
      <div className="flex flex-wrap gap-1.5 mb-4">
        {rankedPlayerIds.map((id) => {
          const p = playerMap.get(id);
          if (!p) return null;
          const active = visibleIds.includes(id);
          const color = colorMap.get(id) || '#3b82f6';
          const latestVal = activePoint?.ratings[id] ?? 1200;
          return (
            <button
              key={id}
              type="button"
              onClick={() => togglePlayer(id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all ${
                active
                  ? 'bg-white dark:bg-surface-800 border-surface-300 dark:border-surface-600 text-surface-900 dark:text-white shadow-2xs'
                  : 'bg-surface-50 dark:bg-surface-900/40 border-surface-200/70 dark:border-surface-700/50 text-surface-400 opacity-65 hover:opacity-100'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
              <span>{p.name}</span>
              <span className="text-[10px] font-bold text-surface-500 dark:text-surface-400">{latestVal}</span>
            </button>
          );
        })}
      </div>

      {/* Multi-line SVG */}
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-auto min-w-[420px] select-none"
          onMouseLeave={() => setHoveredIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * svgW;
            const clamped = Math.max(pad.left, Math.min(svgW - pad.right, relX));
            const ratio = (clamped - pad.left) / plotW;
            const idx = Math.round(ratio * (sampled.length - 1));
            setHoveredIdx(Math.max(0, Math.min(sampled.length - 1, idx)));
          }}
        >
          {/* Gridlines & Y labels */}
          {yTicks.map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={svgW - pad.right}
                  y2={y}
                  className="stroke-surface-200 dark:stroke-surface-700/70"
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
                <text x={pad.left - 8} y={y + 3.5} textAnchor="end" className="fill-surface-400 text-[10px] font-medium">
                  {tick}
                </text>
              </g>
            );
          })}

          {/* 1200 starting reference line */}
          {baseline1200Y >= pad.top && baseline1200Y <= pad.top + plotH && (
            <line
              x1={pad.left}
              y1={baseline1200Y}
              x2={svgW - pad.right}
              y2={baseline1200Y}
              className="stroke-amber-400/70 dark:stroke-amber-500/50"
              strokeDasharray="5 4"
              strokeWidth={1.25}
            />
          )}

          {/* Hover vertical crosshair */}
          {hoveredIdx !== null && (
            <line
              x1={getX(hoveredIdx)}
              y1={pad.top}
              x2={getX(hoveredIdx)}
              y2={pad.top + plotH}
              className="stroke-surface-400 dark:stroke-surface-500"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
          )}

          {/* Player polylines */}
          {visibleIds.map((id) => {
            const color = colorMap.get(id) || '#3b82f6';
            const pointsStr = sampled
              .map((pt, i) => `${getX(i).toFixed(1)},${getY(pt.ratings[id] ?? 1200).toFixed(1)}`)
              .join(' ');
            const highlightIndex = hoveredIdx !== null ? hoveredIdx : sampled.length - 1;
            const highlightVal = sampled[highlightIndex]?.ratings[id] ?? 1200;

            return (
              <g key={id}>
                <polyline
                  fill="none"
                  stroke={color}
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={pointsStr}
                />
                <circle
                  cx={getX(highlightIndex)}
                  cy={getY(highlightVal)}
                  r={hoveredIdx !== null ? 4.5 : 3.5}
                  fill={color}
                  className="stroke-white dark:stroke-surface-800"
                  strokeWidth={1.75}
                />
              </g>
            );
          })}

          {/* X axis date ticks */}
          {[...new Set(xLabelIndices)].map((idx) => (
            <text
              key={idx}
              x={getX(idx)}
              y={svgH - 6}
              textAnchor={idx === 0 ? 'start' : idx === sampled.length - 1 ? 'end' : 'middle'}
              className="fill-surface-400 text-[10px] font-medium"
            >
              {sampled[idx]?.date.slice(0, 10)}
            </text>
          ))}
        </svg>
      </div>

      {/* Hover status bar */}
      <div className="mt-2 pt-2.5 border-t border-surface-100 dark:border-surface-700/70 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-surface-900 dark:text-white">
            {hoveredIdx !== null ? `Session #${activePoint.index}` : 'Latest Ratings'}
          </span>
          <span className="text-surface-400">·</span>
          <span className="text-surface-500">{activePoint.date.slice(0, 10)}</span>
          {activePoint.gameTitle !== 'Start' && (
            <span className="px-2 py-0.5 rounded-md bg-surface-100 dark:bg-surface-700/60 text-surface-700 dark:text-surface-200 font-medium truncate max-w-[220px]">
              {activePoint.gameTitle}
            </span>
          )}
        </div>
        <span className="text-[11px] text-surface-400">Dashed line = 1200 baseline</span>
      </div>
    </div>
  );
}
