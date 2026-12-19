import { useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import type { PlayLog, Game } from '../../store/useBoardGameStore';

interface ActivityHeatmapProps {
  logs: PlayLog[];
  games: Game[];
}

interface DayCell {
  dateStr: string;
  count: number;
  games: string[];
  inYear: boolean;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ActivityHeatmap({ logs, games }: ActivityHeatmapProps) {
  const availableYears = useMemo(() => {
    const years = new Set<number>();
    for (const l of logs) {
      const y = Number(l.date.slice(0, 4));
      if (Number.isFinite(y)) years.add(y);
    }
    if (years.size === 0) years.add(new Date().getFullYear());
    return [...years].sort((a, b) => b - a);
  }, [logs]);

  const [selectedYear, setSelectedYear] = useState<number>(availableYears[0]);
  const activeYear = availableYears.includes(selectedYear) ? selectedYear : availableYears[0];
  const [hovered, setHovered] = useState<DayCell | null>(null);

  const { weeks, monthLabels, activeDays, totalInYear, maxInDay } = useMemo(() => {
    const gameMap = new Map(games.map((g) => [g.id, g.title]));
    const dayMap = new Map<string, { count: number; games: Set<string> }>();
    let total = 0;

    for (const l of logs) {
      const d = l.date.slice(0, 10);
      if (!d.startsWith(`${activeYear}-`)) continue;
      total++;
      const rec = dayMap.get(d) || { count: 0, games: new Set<string>() };
      rec.count += 1;
      const title = gameMap.get(l.gameId);
      if (title) rec.games.add(title);
      dayMap.set(d, rec);
    }

    const jan1 = new Date(Date.UTC(activeYear, 0, 1));
    const dec31 = new Date(Date.UTC(activeYear, 11, 31));
    const startOffset = jan1.getUTCDay(); // 0 = Sun
    const cursor = new Date(jan1);
    cursor.setUTCDate(cursor.getUTCDate() - startOffset);

    const weekColumns: DayCell[][] = [];
    const months: { weekIdx: number; label: string }[] = [];
    let lastMonth = -1;
    let maxCount = 0;

    while (cursor <= dec31 || weekColumns.length === 0 || weekColumns[weekColumns.length - 1].length < 7) {
      const col: DayCell[] = [];
      const weekIdx = weekColumns.length;
      for (let dow = 0; dow < 7; dow++) {
        const y = cursor.getUTCFullYear();
        const m = cursor.getUTCMonth();
        const day = cursor.getUTCDate();
        const inYear = y === activeYear;
        const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const rec = inYear ? dayMap.get(dateStr) : undefined;
        const count = rec?.count || 0;
        if (count > maxCount) maxCount = count;

        if (inYear && m !== lastMonth && day <= 7) {
          months.push({ weekIdx, label: MONTH_NAMES[m] });
          lastMonth = m;
        }

        col.push({
          dateStr,
          count,
          games: rec ? [...rec.games] : [],
          inYear,
        });
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
      weekColumns.push(col);
      if (cursor > dec31) break;
    }

    return {
      weeks: weekColumns,
      monthLabels: months,
      activeDays: dayMap.size,
      totalInYear: total,
      maxInDay: maxCount,
    };
  }, [logs, games, activeYear]);

  const getCellClass = (count: number, inYear: boolean) => {
    if (!inYear) return 'fill-transparent';
    if (count === 0) return 'fill-surface-100 dark:fill-surface-800/80 stroke-surface-200/70 dark:stroke-surface-700/40';
    if (count === 1) return 'fill-emerald-200 dark:fill-emerald-900/80';
    if (count === 2) return 'fill-emerald-400 dark:fill-emerald-700';
    if (count <= 4) return 'fill-emerald-500 dark:fill-emerald-500';
    return 'fill-emerald-600 dark:fill-emerald-400';
  };

  const cellSize = 12;
  const gap = 3;
  const step = cellSize + gap;
  const padLeft = 28;
  const padTop = 18;
  const svgW = padLeft + weeks.length * step + 4;
  const svgH = padTop + 7 * step + 2;

  return (
    <div className="card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <CalendarDays className="text-emerald-500" size={20} />
          <div>
            <h3 className="text-lg font-bold font-display leading-tight">Play Activity Calendar</h3>
            <p className="text-xs text-surface-500">
              {totalInYear} plays across {activeDays} active days in {activeYear}
              {maxInDay > 0 ? ` · Peak: ${maxInDay} plays/day` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {availableYears.length > 1 && (
            <select
              value={activeYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="text-xs font-semibold bg-surface-100 dark:bg-surface-900 border border-surface-200 dark:border-surface-700 rounded-lg px-2.5 py-1"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
          <div className="hidden sm:flex items-center gap-1 text-[10px] text-surface-400">
            <span>Less</span>
            <span className="w-2.5 h-2.5 rounded-[2px] bg-surface-100 dark:bg-surface-800 border border-surface-200 dark:border-surface-700" />
            <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-200 dark:bg-emerald-900" />
            <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-400 dark:bg-emerald-700" />
            <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-500" />
            <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-600 dark:bg-emerald-400" />
            <span>More</span>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-auto min-w-[680px] select-none"
          onMouseLeave={() => setHovered(null)}
        >
          {/* Month labels */}
          {monthLabels.map((m) => (
            <text
              key={`${m.label}-${m.weekIdx}`}
              x={padLeft + m.weekIdx * step}
              y={11}
              className="fill-surface-400 text-[10px] font-medium"
            >
              {m.label}
            </text>
          ))}

          {/* Weekday labels */}
          {[
            { row: 1, label: 'Mon' },
            { row: 3, label: 'Wed' },
            { row: 5, label: 'Fri' },
          ].map((d) => (
            <text
              key={d.label}
              x={0}
              y={padTop + d.row * step + 9}
              className="fill-surface-400 text-[9px] font-medium"
            >
              {d.label}
            </text>
          ))}

          {/* Day cells */}
          {weeks.map((week, wIdx) =>
            week.map((cell, dow) => (
              <rect
                key={cell.dateStr}
                x={padLeft + wIdx * step}
                y={padTop + dow * step}
                width={cellSize}
                height={cellSize}
                rx={2.5}
                strokeWidth={hovered?.dateStr === cell.dateStr && cell.inYear ? 1.5 : 0.5}
                className={`${getCellClass(cell.count, cell.inYear)} ${
                  hovered?.dateStr === cell.dateStr && cell.inYear
                    ? 'stroke-surface-900 dark:stroke-white'
                    : ''
                } transition-colors cursor-pointer`}
                onMouseEnter={() => {
                  if (cell.inYear) setHovered(cell);
                }}
              />
            ))
          )}
        </svg>
      </div>

      {/* Hover readout */}
      <div className="mt-2 pt-2.5 border-t border-surface-100 dark:border-surface-700/70 min-h-[28px] flex flex-wrap items-center justify-between gap-2 text-xs">
        {hovered ? (
          <>
            <div className="flex items-center gap-2">
              <span className="font-bold text-surface-900 dark:text-white">{hovered.dateStr}</span>
              <span
                className={`px-2 py-0.5 rounded-full font-semibold ${
                  hovered.count > 0
                    ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-surface-100 dark:bg-surface-800 text-surface-500'
                }`}
              >
                {hovered.count === 0 ? 'No plays' : `${hovered.count} ${hovered.count === 1 ? 'play' : 'plays'}`}
              </span>
            </div>
            {hovered.games.length > 0 && (
              <span className="text-surface-500 truncate max-w-[520px]">
                {hovered.games.slice(0, 4).join(', ')}
                {hovered.games.length > 4 ? ` +${hovered.games.length - 4} more` : ''}
              </span>
            )}
          </>
        ) : (
          <span className="text-surface-400">Hover over any day square to see games played on that date.</span>
        )}
      </div>
    </div>
  );
}
