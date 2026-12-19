import { useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useBoardGameStore, getGamePlayCounts, type Game } from '../store/useBoardGameStore';
import {
  Gamepad2,
  Trophy,
  Clock,
  RefreshCw,
  Star,
  Plus,
  ArrowRight,
  Hash,
  TrendingUp,
  ImageIcon,
  Sparkles,
} from 'lucide-react';
import { format } from 'date-fns';
import {
  buildMonthlyTrend,
  calculateHIndex,
  getSessionGroup,
  parseDurationMinutes,
} from '../lib/statsUtils';
import GameHistoryModal from '../components/GameHistoryModal';

function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = seed + 1;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { games, players, logs } = useBoardGameStore();
  const [pickSeed, setPickSeed] = useState(1);
  const [pickMode, setPickMode] = useState<'diverse' | 'unplayed'>('diverse');
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);

  const playCounts = useMemo(() => getGamePlayCounts(logs), [logs]);
  const gameMap = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);

  const recommendedGames = useMemo((): Game[] => {
    if (games.length === 0) return [];

    if (pickMode === 'unplayed') {
      const unplayedOwned = games.filter(
        (g) => g.status === 'Owned' && (playCounts[g.id] || 0) === 0
      );
      return seededShuffle(unplayedOwned, pickSeed).slice(0, 4);
    }

    const light = seededShuffle(games.filter((g) => g.weight < 2.0), pickSeed + 11);
    const medium = seededShuffle(games.filter((g) => g.weight >= 2.0 && g.weight < 3.0), pickSeed + 23);
    const heavy = seededShuffle(games.filter((g) => g.weight >= 3.0 && g.weight <= 4.0), pickSeed + 37);
    const veryHeavy = seededShuffle(games.filter((g) => g.weight > 4.0), pickSeed + 53);

    const selection: Game[] = [];
    for (const bucket of [light, medium, heavy, veryHeavy]) {
      if (bucket.length > 0) selection.push(bucket[0]);
    }
    if (selection.length < 4 && games.length >= 4) {
      const chosen = new Set(selection.map((g) => g.id));
      const remaining = seededShuffle(games.filter((g) => !chosen.has(g.id)), pickSeed + 71);
      selection.push(...remaining.slice(0, 4 - selection.length));
    }
    return selection.slice(0, 4);
  }, [games, pickSeed, pickMode, playCounts]);

  const overview = useMemo(() => {
    const totalPlays = logs.length;
    const uniqueDays = new Set(logs.map((l) => l.date.slice(0, 10))).size;
    let totalMinutes = 0;
    for (const l of logs) {
      totalMinutes += parseDurationMinutes(gameMap.get(l.gameId)?.duration);
    }
    const totalHours = Math.round((totalMinutes / 60) * 10) / 10;

    const owned = games.filter((g) => g.status === 'Owned');
    const ownedPlayed = owned.filter((g) => (playCounts[g.id] || 0) > 0).length;
    const unplayedOwnedCount = owned.length - ownedPlayed;
    const { hIndex, neededForNext } = calculateHIndex(logs);

    const playerWins: Record<string, number> = {};
    const playerPlays: Record<string, number> = {};
    for (const l of logs) {
      for (const ps of l.players) {
        playerPlays[ps.playerId] = (playerPlays[ps.playerId] || 0) + 1;
      }
      for (const wid of l.winnerIds) {
        playerWins[wid] = (playerWins[wid] || 0) + 1;
      }
    }
    const topWinnerEntry = Object.entries(playerWins).sort((a, b) => b[1] - a[1])[0];
    let topPlayer: { id: string; name: string; wins: number; winRate: number; imageUrl?: string } | null = null;
    if (topWinnerEntry) {
      const p = playerMap.get(topWinnerEntry[0]);
      if (p) {
        const pPlays = playerPlays[p.id] || 1;
        topPlayer = {
          id: p.id,
          name: p.name,
          wins: topWinnerEntry[1],
          winRate: Math.round((topWinnerEntry[1] / pPlays) * 100),
          imageUrl: p.imageUrl,
        };
      }
    }

    // Group mix
    const groupCounts = { Couple: 0, Family: 0, Friend: 0, Mixed: 0 };
    for (const l of logs) {
      groupCounts[getSessionGroup(l, playerMap)] += 1;
    }

    const monthly = buildMonthlyTrend(logs, games, players).slice(-6);

    return {
      totalPlays,
      uniqueDays,
      totalHours,
      ownedTotal: owned.length,
      ownedPlayed,
      unplayedOwnedCount,
      hIndex,
      neededForNext,
      topPlayer,
      groupCounts,
      monthly,
    };
  }, [logs, games, players, playCounts, gameMap, playerMap]);

  const recentLogs = useMemo(
    () => [...logs].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 5),
    [logs]
  );

  const topGames = useMemo(
    () =>
      [...games]
        .filter((g) => (playCounts[g.id] || 0) > 0)
        .sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0))
        .slice(0, 5),
    [games, playCounts]
  );

  const maxMonthPlays = Math.max(...overview.monthly.map((m) => m.totalPlays), 1);
  const maxTopGamePlays = topGames[0] ? playCounts[topGames[0].id] || 1 : 1;

  return (
    <div className="space-y-6">
      {/* Header + Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-bold text-surface-900 dark:text-white">Overview</h2>
          <p className="text-sm text-surface-500">Your tabletop pulse at a glance</p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link to="/statistics" className="btn btn-secondary text-sm">
            <TrendingUp size={16} />
            <span>Full Analytics</span>
          </Link>
          <button
            type="button"
            onClick={() => navigate('/play-log?new=1')}
            className="btn btn-primary text-sm"
          >
            <Plus size={16} />
            <span>Log Play</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to="/collection"
          className="card p-5 flex items-center gap-4 border-l-4 border-l-primary-500 hover:border-primary-300 dark:hover:border-primary-700"
        >
          <div className="p-3 bg-primary-100 text-primary-600 rounded-xl dark:bg-primary-900/40 dark:text-primary-400 shrink-0">
            <Gamepad2 size={22} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-surface-500 dark:text-surface-400">
              Collection
            </p>
            <p className="text-2xl font-display font-bold">{games.length}</p>
            <p className="text-[11px] text-surface-500 truncate">
              {overview.ownedPlayed}/{overview.ownedTotal} owned played
            </p>
          </div>
        </Link>

        <Link
          to="/play-log"
          className="card p-5 flex items-center gap-4 border-l-4 border-l-amber-500 hover:border-amber-300 dark:hover:border-amber-700"
        >
          <div className="p-3 bg-amber-100 text-amber-600 rounded-xl dark:bg-amber-900/40 dark:text-amber-400 shrink-0">
            <Clock size={22} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-surface-500 dark:text-surface-400">
              Total Plays
            </p>
            <p className="text-2xl font-display font-bold">{overview.totalPlays}</p>
            <p className="text-[11px] text-surface-500 truncate">
              ~{overview.totalHours}h · {overview.uniqueDays} active days
            </p>
          </div>
        </Link>

        <Link
          to="/statistics"
          className="card p-5 flex items-center gap-4 border-l-4 border-l-teal-500 hover:border-teal-300 dark:hover:border-teal-700"
        >
          <div className="p-3 bg-teal-100 text-teal-600 rounded-xl dark:bg-teal-900/40 dark:text-teal-400 shrink-0">
            <Hash size={22} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-surface-500 dark:text-surface-400">
              BGG H-Index
            </p>
            <p className="text-2xl font-display font-bold">{overview.hIndex}</p>
            <p className="text-[11px] text-surface-500 truncate">
              +{overview.neededForNext} plays for H-{overview.hIndex + 1} · {players.length} players
            </p>
          </div>
        </Link>

        <Link
          to="/players"
          className="card p-5 flex items-center gap-4 border-l-4 border-l-rose-500 overflow-hidden relative hover:border-rose-300 dark:hover:border-rose-700"
        >
          <div className="p-3 bg-rose-100 text-rose-600 rounded-xl dark:bg-rose-900/40 dark:text-rose-400 z-10 shrink-0">
            <Trophy size={22} />
          </div>
          <div className="z-10 min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-surface-500 dark:text-surface-400">
              Top Winner
            </p>
            <div className="flex items-center gap-2 mt-0.5">
              {overview.topPlayer?.imageUrl && (
                <img
                  src={overview.topPlayer.imageUrl}
                  alt={overview.topPlayer.name}
                  className="w-6 h-6 rounded-full object-cover shrink-0 border border-surface-200 dark:border-surface-700"
                />
              )}
              <p className="text-xl font-display font-bold truncate">
                {overview.topPlayer ? overview.topPlayer.name : '-'}
              </p>
            </div>
            {overview.topPlayer && (
              <p className="text-[11px] text-surface-500">
                {overview.topPlayer.wins} wins · {overview.topPlayer.winRate}% rate
              </p>
            )}
          </div>
          {overview.topPlayer?.imageUrl && (
            <div className="absolute right-0 top-0 bottom-0 w-20 opacity-10 dark:opacity-20 pointer-events-none">
              <img src={overview.topPlayer.imageUrl} alt="" className="w-full h-full object-cover rounded-l-full scale-110" />
            </div>
          )}
        </Link>
      </div>

      {/* Activity Pulse + Group Mix */}
      {overview.totalPlays > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 card p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-bold font-display text-surface-900 dark:text-white flex items-center gap-2">
                  <TrendingUp size={17} className="text-primary-500" />
                  Recent 6-Month Pace
                </h3>
                <p className="text-xs text-surface-500">Monthly play volume across your latest sessions</p>
              </div>
              <Link
                to="/statistics"
                className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline inline-flex items-center gap-1"
              >
                Details <ArrowRight size={13} />
              </Link>
            </div>
            <div className="flex items-end gap-3 h-28 pt-2">
              {overview.monthly.map((m) => {
                const hPct = Math.max(m.totalPlays > 0 ? 12 : 4, Math.round((m.totalPlays / maxMonthPlays) * 100));
                return (
                  <div key={m.monthKey} className="flex-1 flex flex-col items-center gap-1.5 group">
                    <span className="text-[11px] font-bold text-surface-600 dark:text-surface-300">
                      {m.totalPlays}
                    </span>
                    <div className="w-full h-20 flex items-end justify-center">
                      <div
                        className="w-full max-w-[38px] rounded-t-lg bg-gradient-to-t from-primary-600 to-primary-400 dark:from-primary-500 dark:to-indigo-400 transition-all duration-300 group-hover:brightness-110"
                        style={{ height: `${hPct}%` }}
                        title={`${m.monthKey}: ${m.totalPlays} plays (~${m.totalHours}h)`}
                      />
                    </div>
                    <span className="text-[11px] font-medium text-surface-500">{m.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card p-5 flex flex-col justify-between">
            <div>
              <h3 className="font-bold font-display text-surface-900 dark:text-white mb-1">Group Balance</h3>
              <p className="text-xs text-surface-500">How your {overview.totalPlays} plays split by table</p>
            </div>
            <div className="space-y-3 my-4">
              {(
                [
                  { key: 'Couple', label: 'Couple', color: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-400' },
                  { key: 'Family', label: 'Family', color: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400' },
                  { key: 'Friend', label: 'Friend', color: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400' },
                ] as const
              ).map((g) => {
                const count = overview.groupCounts[g.key];
                const pct = Math.round((count / overview.totalPlays) * 100);
                return (
                  <div key={g.key} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className={`font-bold ${g.text}`}>{g.label}</span>
                      <span className="text-surface-500">
                        <strong className="text-surface-900 dark:text-white">{count}</strong> ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-surface-100 dark:bg-surface-900/60 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${g.color}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="pt-2 border-t border-surface-100 dark:border-surface-700/60 flex items-center justify-between text-xs text-surface-500">
              <span>Unplayed Owned</span>
              <Link
                to="/collection"
                className="font-bold text-amber-600 dark:text-amber-400 hover:underline"
              >
                {overview.unplayedOwnedCount} games waiting
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Recommended Games / Shelf of Shame Spotlight */}
      {games.length > 0 && (
        <div className="card border-primary-100 dark:border-primary-900/50 bg-gradient-to-br from-white to-primary-50/30 dark:from-surface-800 dark:to-primary-900/10">
          <div className="p-4 border-b border-primary-100 dark:border-primary-900/30 flex flex-wrap justify-between items-center gap-3">
            <h3 className="font-bold flex items-center gap-2 text-primary-900 dark:text-primary-100">
              {pickMode === 'diverse' ? (
                <Star size={18} className="text-amber-500 fill-amber-500" />
              ) : (
                <Sparkles size={18} className="text-violet-500" />
              )}
              {pickMode === 'diverse' ? 'Table Picks Across Weights' : 'Shelf of Shame Spotlight'}
            </h3>
            <div className="flex items-center gap-2">
              <div className="flex bg-surface-100 dark:bg-surface-900/60 p-0.5 rounded-lg border border-surface-200 dark:border-surface-700 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setPickMode('diverse')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    pickMode === 'diverse'
                      ? 'bg-white dark:bg-surface-700 text-primary-600 dark:text-primary-300 shadow-2xs'
                      : 'text-surface-500'
                  }`}
                >
                  Diverse
                </button>
                <button
                  type="button"
                  onClick={() => setPickMode('unplayed')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    pickMode === 'unplayed'
                      ? 'bg-white dark:bg-surface-700 text-violet-600 dark:text-violet-300 shadow-2xs'
                      : 'text-surface-500'
                  }`}
                >
                  Unplayed ({overview.unplayedOwnedCount})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPickSeed((s) => s + 1)}
                className="p-1.5 hover:bg-primary-100 dark:hover:bg-primary-900/50 text-primary-600 dark:text-primary-400 rounded-lg transition-all active:rotate-180 duration-300"
                title="Shuffle picks"
              >
                <RefreshCw size={17} />
              </button>
            </div>
          </div>
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {recommendedGames.map((game) => (
              <button
                key={game.id}
                type="button"
                onClick={() => setSelectedGameId(game.id)}
                className="text-left flex items-center gap-3 p-3 bg-white/70 dark:bg-surface-900/50 rounded-xl border border-primary-50 dark:border-primary-900/20 hover:border-primary-300 dark:hover:border-primary-700 hover:shadow-md transition-all group cursor-pointer"
              >
                <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 shadow-sm bg-surface-100 dark:bg-surface-800">
                  {game.imageUrl ? (
                    <img
                      src={game.imageUrl}
                      alt={game.title}
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-surface-400">
                      <Gamepad2 size={20} />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <h4 className="font-bold text-sm text-surface-900 dark:text-white truncate group-hover:text-primary-600 dark:group-hover:text-primary-400">
                    {game.title}
                  </h4>
                  <p className="text-[10px] text-surface-500 font-medium uppercase tracking-wider">
                    {game.players}P • {game.duration}m
                  </p>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">
                      W {game.weight}
                    </span>
                    <span className="text-[10px] text-surface-400">
                      {playCounts[game.id] || 0} plays
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Recent Plays & Most Played Games */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card flex flex-col">
          <div className="p-5 border-b border-surface-200 dark:border-surface-700 flex justify-between items-center bg-surface-50 dark:bg-surface-800/50">
            <h3 className="font-semibold font-display">Recent Play Sessions</h3>
            <Link
              to="/play-log"
              className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline inline-flex items-center gap-1"
            >
              View all <ArrowRight size={13} />
            </Link>
          </div>
          <div className="p-0 overflow-hidden flex-1">
            {recentLogs.length === 0 ? (
              <div className="p-8 text-center text-surface-500">No play sessions logged yet.</div>
            ) : (
              <ul className="divide-y divide-surface-200 dark:divide-surface-700">
                {recentLogs.map((log) => {
                  const game = gameMap.get(log.gameId);
                  const winnerNames = log.winnerIds
                    .map((id) => playerMap.get(id)?.name)
                    .filter(Boolean)
                    .join(', ');
                  return (
                    <li
                      key={log.id}
                      onClick={() => game && setSelectedGameId(game.id)}
                      className="p-4 hover:bg-surface-50 dark:hover:bg-surface-700/50 transition-colors cursor-pointer"
                    >
                      <div className="flex justify-between items-start gap-3">
                        <div className="flex gap-3 min-w-0">
                          {game?.imageUrl ? (
                            <img
                              src={game.imageUrl}
                              alt={game.title}
                              className="w-12 h-12 rounded-lg object-cover shadow-sm bg-surface-200 shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-primary-100 flex items-center justify-center text-primary-600 shrink-0">
                              <Gamepad2 size={20} />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-surface-900 dark:text-white truncate">
                              {game?.title || 'Unknown Game'}
                            </p>
                            <p className="text-xs text-surface-500 dark:text-surface-400 flex items-center gap-1.5 mt-0.5">
                              <span>{format(new Date(log.date), 'MMM d, yyyy')}</span>
                              <span>•</span>
                              <span>{log.players.length}P</span>
                              {log.imageUrls && log.imageUrls.length > 0 && (
                                <span className="inline-flex items-center gap-0.5 text-primary-500">
                                  • <ImageIcon size={11} /> {log.imageUrls.length}
                                </span>
                              )}
                            </p>
                            {log.reviewMemo && (
                              <p className="text-xs text-surface-400 italic truncate mt-0.5 max-w-[260px]">
                                "{log.reviewMemo}"
                              </p>
                            )}
                          </div>
                        </div>
                        {winnerNames && (
                          <div className="flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-900/20 px-2.5 py-1 rounded-full shrink-0">
                            <Trophy size={11} />
                            <span className="truncate max-w-[100px]">{winnerNames}</span>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="card flex flex-col">
          <div className="p-5 border-b border-surface-200 dark:border-surface-700 flex justify-between items-center bg-surface-50 dark:bg-surface-800/50">
            <h3 className="font-semibold font-display">Most Played Games</h3>
            <Link
              to="/statistics"
              className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline inline-flex items-center gap-1"
            >
              Rankings <ArrowRight size={13} />
            </Link>
          </div>
          <div className="p-0 overflow-hidden flex-1">
            {topGames.length === 0 ? (
              <div className="p-8 text-center text-surface-500">No games played yet.</div>
            ) : (
              <ul className="divide-y divide-surface-200 dark:divide-surface-700">
                {topGames.map((game, index) => {
                  const count = playCounts[game.id] || 0;
                  const estHours = Math.round((count * parseDurationMinutes(game.duration)) / 6) / 10;
                  const pct = Math.max(8, Math.round((count / maxTopGamePlays) * 100));
                  return (
                    <li
                      key={game.id}
                      onClick={() => setSelectedGameId(game.id)}
                      className="p-4 hover:bg-surface-50 dark:hover:bg-surface-700/50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-3 mb-1.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                              index === 0
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                                : 'bg-surface-200 dark:bg-surface-700 text-surface-600 dark:text-surface-400'
                            }`}
                          >
                            {index + 1}
                          </div>
                          {game.imageUrl && (
                            <img
                              src={game.imageUrl}
                              alt={game.title}
                              className="w-9 h-9 rounded-lg object-cover shrink-0 border border-surface-200 dark:border-surface-700"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-surface-900 dark:text-surface-50 truncate">{game.title}</p>
                            <p className="text-xs text-surface-500">
                              {game.players}P • {game.duration}m • W {game.weight} • ~{estHours}h
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center justify-center bg-primary-100 text-primary-700 dark:bg-primary-900/50 dark:text-primary-300 rounded-lg px-2.5 py-1 text-xs font-bold shrink-0">
                          {count} plays
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-surface-100 dark:bg-surface-900/60 rounded-full overflow-hidden pl-9">
                        <div
                          className="h-full bg-primary-500/80 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      {selectedGameId && (
        <GameHistoryModal gameId={selectedGameId} onClose={() => setSelectedGameId(null)} />
      )}
    </div>
  );
}
