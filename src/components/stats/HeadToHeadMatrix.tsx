import { useMemo, useState } from 'react';
import { Swords } from 'lucide-react';
import type { Player, PlayLog } from '../../store/useBoardGameStore';

interface HeadToHeadMatrixProps {
  players: Player[];
  logs: PlayLog[];
  onSelectPlayer: (playerId: string) => void;
}

interface CellRecord {
  wins: number;
  losses: number;
  ties: number;
  games: number;
  winRate: number;
}

export function HeadToHeadMatrix({ players, logs, onSelectPlayer }: HeadToHeadMatrixProps) {
  const [hoveredCell, setHoveredCell] = useState<{
    rowName: string;
    colName: string;
    record: CellRecord;
  } | null>(null);

  const { activePlayers, matrix } = useMemo(() => {
    const playCount = new Map<string, number>();
    for (const l of logs) {
      for (const ps of l.players) {
        playCount.set(ps.playerId, (playCount.get(ps.playerId) || 0) + 1);
      }
    }

    const active = players
      .filter((p) => (playCount.get(p.id) || 0) > 0)
      .sort((a, b) => (playCount.get(b.id) || 0) - (playCount.get(a.id) || 0))
      .slice(0, 10);

    const grid = new Map<string, CellRecord>();

    for (const l of logs) {
      for (let i = 0; i < l.players.length; i++) {
        for (let j = 0; j < l.players.length; j++) {
          if (i === j) continue;
          const a = l.players[i];
          const b = l.players[j];
          const key = `${a.playerId}|${b.playerId}`;
          const rec = grid.get(key) || { wins: 0, losses: 0, ties: 0, games: 0, winRate: 0 };
          rec.games += 1;
          if (a.score > b.score) rec.wins += 1;
          else if (a.score < b.score) rec.losses += 1;
          else rec.ties += 1;
          rec.winRate = Math.round((rec.wins / rec.games) * 100);
          grid.set(key, rec);
        }
      }
    }

    return { activePlayers: active, matrix: grid };
  }, [players, logs]);

  if (activePlayers.length < 2) {
    return null;
  }

  const getCellStyle = (rec: CellRecord | undefined) => {
    if (!rec || rec.games === 0) {
      return 'bg-surface-50 dark:bg-surface-900/30 text-surface-300 dark:text-surface-600';
    }
    if (rec.winRate >= 65) {
      return 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 border-emerald-300/50 dark:border-emerald-700/50';
    }
    if (rec.winRate >= 52) {
      return 'bg-emerald-500/10 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400';
    }
    if (rec.winRate >= 48) {
      return 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300';
    }
    if (rec.winRate >= 35) {
      return 'bg-rose-500/10 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400';
    }
    return 'bg-rose-500/20 dark:bg-rose-500/25 text-rose-800 dark:text-rose-300 border-rose-300/50 dark:border-rose-700/50';
  };

  return (
    <div className="card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Swords className="text-rose-500" size={20} />
          <div>
            <h3 className="text-lg font-bold font-display leading-tight">Head-to-Head Matrix</h3>
            <p className="text-xs text-surface-500">Row player win rate against Column opponent (by session score)</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-surface-500">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/30" /> Winning
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500/30" /> Even
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/30" /> Trailing
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-xs">
          <thead>
            <tr>
              <th className="p-2 text-left text-[10px] font-bold uppercase tracking-wider text-surface-400">
                Row vs Col
              </th>
              {activePlayers.map((col) => (
                <th key={col.id} className="p-1.5 text-center min-w-[62px]">
                  <button
                    type="button"
                    onClick={() => onSelectPlayer(col.id)}
                    className="inline-flex flex-col items-center gap-1 group cursor-pointer"
                    title={col.name}
                  >
                    {col.imageUrl ? (
                      <img
                        src={col.imageUrl}
                        alt={col.name}
                        className="w-6 h-6 rounded-full object-cover border border-surface-200 dark:border-surface-700 group-hover:border-primary-500"
                      />
                    ) : (
                      <div className="w-6 h-6 rounded-full bg-surface-200 dark:bg-surface-700 flex items-center justify-center text-[10px] font-bold">
                        {col.name.charAt(0)}
                      </div>
                    )}
                    <span className="font-semibold text-surface-700 dark:text-surface-300 group-hover:text-primary-600 dark:group-hover:text-primary-400 truncate max-w-[60px]">
                      {col.name}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activePlayers.map((row) => (
              <tr key={row.id}>
                <td className="p-1.5 pr-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSelectPlayer(row.id)}
                    className="inline-flex items-center gap-2 font-semibold text-surface-800 dark:text-surface-200 hover:text-primary-600 dark:hover:text-primary-400 cursor-pointer"
                  >
                    {row.imageUrl ? (
                      <img
                        src={row.imageUrl}
                        alt={row.name}
                        className="w-6 h-6 rounded-full object-cover border border-surface-200 dark:border-surface-700"
                      />
                    ) : (
                      <div className="w-6 h-6 rounded-full bg-surface-200 dark:bg-surface-700 flex items-center justify-center text-[10px] font-bold">
                        {row.name.charAt(0)}
                      </div>
                    )}
                    <span className="truncate max-w-[80px]">{row.name}</span>
                  </button>
                </td>
                {activePlayers.map((col) => {
                  if (row.id === col.id) {
                    return (
                      <td
                        key={col.id}
                        className="p-2 text-center rounded-lg bg-surface-100/70 dark:bg-surface-800/80 text-surface-300 dark:text-surface-600"
                      >
                        —
                      </td>
                    );
                  }
                  const rec = matrix.get(`${row.id}|${col.id}`);
                  return (
                    <td
                      key={col.id}
                      onMouseEnter={() => {
                        if (rec) setHoveredCell({ rowName: row.name, colName: col.name, record: rec });
                      }}
                      onMouseLeave={() => setHoveredCell(null)}
                      className={`p-1.5 text-center rounded-lg border border-transparent transition-transform hover:scale-105 cursor-default ${getCellStyle(rec)}`}
                    >
                      {rec ? (
                        <div className="flex flex-col leading-tight">
                          <span className="font-bold text-xs">{rec.winRate}%</span>
                          <span className="text-[9px] opacity-75">
                            {rec.wins}-{rec.losses}
                            {rec.ties > 0 ? `-${rec.ties}` : ''}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[10px]">·</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 pt-2.5 border-t border-surface-100 dark:border-surface-700/70 min-h-[26px] text-xs flex items-center justify-between">
        {hoveredCell ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-surface-900 dark:text-white">
              {hoveredCell.rowName} vs {hoveredCell.colName}
            </span>
            <span className="text-surface-500">
              {hoveredCell.record.wins}W – {hoveredCell.record.losses}L
              {hoveredCell.record.ties > 0 ? ` – ${hoveredCell.record.ties}T` : ''} ({hoveredCell.record.games} matches ·{' '}
              <strong>{hoveredCell.record.winRate}%</strong>)
            </span>
          </div>
        ) : (
          <span className="text-surface-400">Hover any cell to inspect matchup record; click any player for full details.</span>
        )}
      </div>
    </div>
  );
}
