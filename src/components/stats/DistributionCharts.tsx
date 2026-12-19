import { BrainCircuit, Calendar } from 'lucide-react';
import type { WeightBucket } from '../../lib/statsUtils';

interface WeekdayRhythmProps {
  counts: number[]; // length 7: Sun(0) .. Sat(6)
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function WeekdayRhythmChart({ counts }: WeekdayRhythmProps) {
  const total = counts.reduce((a, b) => a + b, 0);
  const max = Math.max(...counts, 1);
  const peakIdx = counts.indexOf(max);

  return (
    <div className="card p-6 flex flex-col">
      <div className="flex items-center gap-2 mb-4">
        <Calendar className="text-amber-500" size={20} />
        <div>
          <h3 className="text-base font-bold font-display leading-tight">Day of Week</h3>
          <p className="text-xs text-surface-500">
            {total > 0 ? `Peak day: ${WEEKDAY_LABELS[peakIdx]} (${max} plays)` : 'When you play most'}
          </p>
        </div>
      </div>

      {total === 0 ? (
        <p className="text-center text-surface-400 py-10 text-sm">No data yet</p>
      ) : (
        <div className="flex-1 flex items-end justify-between gap-2 pt-4 min-h-[175px]">
          {counts.map((count, idx) => {
            const pctHeight = Math.max(count > 0 ? 8 : 3, Math.round((count / max) * 100));
            const isPeak = idx === peakIdx && count > 0;
            const isWeekend = idx === 0 || idx === 6;
            const sharePct = Math.round((count / total) * 100);

            return (
              <div key={WEEKDAY_LABELS[idx]} className="flex-1 flex flex-col items-center gap-1.5 group">
                <span
                  className={`text-[10px] font-bold transition-colors ${
                    isPeak ? 'text-amber-600 dark:text-amber-400' : 'text-surface-400 group-hover:text-surface-700 dark:group-hover:text-surface-200'
                  }`}
                >
                  {count}
                </span>
                <div className="w-full h-28 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[28px] rounded-t-lg transition-all duration-500 ${
                      isPeak
                        ? 'bg-gradient-to-t from-amber-500 to-orange-400 shadow-sm shadow-amber-500/30'
                        : isWeekend
                        ? 'bg-primary-500/80 dark:bg-primary-500/70'
                        : 'bg-surface-300 dark:bg-surface-600 group-hover:bg-primary-400'
                    }`}
                    style={{ height: `${pctHeight}%` }}
                    title={`${WEEKDAY_LABELS[idx]}: ${count} plays (${sharePct}%)`}
                  />
                </div>
                <span
                  className={`text-[11px] font-semibold ${
                    isWeekend ? 'text-surface-900 dark:text-white' : 'text-surface-500 dark:text-surface-400'
                  }`}
                >
                  {WEEKDAY_LABELS[idx]}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface WeightDistributionChartProps {
  buckets: WeightBucket[];
}

export function WeightDistributionChart({ buckets }: WeightDistributionChartProps) {
  const totalPlayed = buckets.reduce((s, b) => s + b.playedCount, 0);
  const totalCollection = buckets.reduce((s, b) => s + b.collectionCount, 0);

  return (
    <div className="card p-6 flex flex-col">
      <div className="flex items-start justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <BrainCircuit className="text-indigo-500" size={20} />
          <div>
            <h3 className="text-base font-bold font-display leading-tight">Complexity Profile</h3>
            <p className="text-xs text-surface-500">Played share vs collection share</p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 text-[11px] text-surface-500 mb-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2 rounded-xs bg-indigo-500" /> Plays ({totalPlayed})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2 rounded-xs bg-surface-300 dark:bg-surface-600" /> Collection ({totalCollection})
        </span>
      </div>

      <div className="space-y-3 flex-1 flex flex-col justify-center">
        {buckets.map((b) => {
          const playedPct = totalPlayed > 0 ? Math.round((b.playedCount / totalPlayed) * 100) : 0;
          const collPct = totalCollection > 0 ? Math.round((b.collectionCount / totalCollection) * 100) : 0;

          return (
            <div key={b.id} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-surface-800 dark:text-surface-200">
                  {b.label} <span className="text-[10px] font-normal text-surface-400">({b.range})</span>
                </span>
                <span className="text-[11px] text-surface-500">
                  <strong className="text-surface-900 dark:text-white">{playedPct}%</strong>
                  <span className="text-surface-400"> ({b.playedCount}) · Lib {collPct}%</span>
                </span>
              </div>
              <div className="space-y-1">
                <div className="w-full h-2 bg-surface-100 dark:bg-surface-900/60 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(b.playedCount > 0 ? 3 : 0, playedPct)}%`, backgroundColor: b.color }}
                  />
                </div>
                <div className="w-full h-1.5 bg-surface-100 dark:bg-surface-900/60 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-surface-300 dark:bg-surface-600 transition-all duration-500"
                    style={{ width: `${Math.max(b.collectionCount > 0 ? 3 : 0, collPct)}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
