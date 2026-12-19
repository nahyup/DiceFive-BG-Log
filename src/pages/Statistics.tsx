import { useMemo, useState } from 'react';
import { useBoardGameStore, getGamePlayCounts } from '../store/useBoardGameStore';
import {
  Medal,
  Gamepad2,
  Calendar,
  Award,
  ChevronRight,
  Trophy,
  History,
  Clock,
  Layers,
  BrainCircuit,
  Users,
  PieChart,
  Flame,
  TrendingUp,
  TrendingDown,
  Hash,
} from 'lucide-react';
import {
  calculatePlayerPerformance,
  calculateEloWithHistory,
  calculateHIndex,
  buildMonthlyTrend,
  buildWeightDistribution,
  calculateHallOfFame,
  parseDurationMinutes,
  getSessionGroup,
} from '../lib/statsUtils';
import { PlayerDetailsModal } from '../components/PlayerDetailsModal';
import GameHistoryModal from '../components/GameHistoryModal';
import { MonthlyTrendChart } from '../components/stats/MonthlyTrendChart';
import { ActivityHeatmap } from '../components/stats/ActivityHeatmap';
import { EloHistoryChart } from '../components/stats/EloHistoryChart';
import { DonutChart, type DonutSlice } from '../components/stats/DonutChart';
import { HeadToHeadMatrix } from '../components/stats/HeadToHeadMatrix';
import { WeekdayRhythmChart, WeightDistributionChart } from '../components/stats/DistributionCharts';
import { HallOfFameGrid } from '../components/stats/HallOfFameGrid';

type GroupFilter = 'All' | 'Family' | 'Friend' | 'Couple';

export default function Statistics() {
  const { games, players, logs } = useBoardGameStore();
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('All');
  const [periodFilter, setPeriodFilter] = useState<string>('all'); // 'all' | '90d' | '30d' | 'YYYY'
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);

  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const gameMap = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const l of logs) {
      const y = l.date.slice(0, 4);
      if (/^\d{4}$/.test(y)) years.add(y);
    }
    return [...years].sort((a, b) => b.localeCompare(a));
  }, [logs]);

  // 1. Period-filtered logs
  const periodLogs = useMemo(() => {
    if (periodFilter === 'all') return logs;
    if (/^\d{4}$/.test(periodFilter)) {
      return logs.filter((l) => l.date.startsWith(`${periodFilter}-`));
    }
    if (logs.length === 0) return [];
    const latestMs = Math.max(...logs.map((l) => new Date(l.date).getTime()));
    const days = periodFilter === '30d' ? 30 : 90;
    const cutoff = latestMs - days * 24 * 60 * 60 * 1000;
    return logs.filter((l) => new Date(l.date).getTime() >= cutoff);
  }, [logs, periodFilter]);

  // 2. Group-filtered players & logs
  const filteredPlayers = useMemo(
    () => (groupFilter === 'All' ? players : players.filter((p) => p.group === groupFilter)),
    [players, groupFilter]
  );

  const filteredLogs = useMemo(() => {
    if (groupFilter === 'All') return periodLogs;
    return periodLogs.filter((l) =>
      l.players.some((ps) => playerMap.get(ps.playerId)?.group === groupFilter)
    );
  }, [periodLogs, groupFilter, playerMap]);

  // 3. Play counts & filtered games
  const filteredPlayCounts = useMemo(() => getGamePlayCounts(filteredLogs), [filteredLogs]);

  const filteredGames = useMemo(() => {
    const withCounts = games.map((g) => ({ ...g, totalPlays: filteredPlayCounts[g.id] || 0 }));
    return groupFilter === 'All' && periodFilter === 'all'
      ? withCounts
      : withCounts.filter((g) => g.totalPlays > 0);
  }, [games, filteredPlayCounts, groupFilter, periodFilter]);

  // 4. ELO scores & trajectory (calculated across periodLogs so ratings stay consistent across groups)
  const { scores: eloScores, history: eloHistory } = useMemo(
    () => calculateEloWithHistory(players, periodLogs, games),
    [players, periodLogs, games]
  );

  const MIN_PLACEMENT_GAMES = 3;

  // 5. Player Rankings
  const playerStats = useMemo(() => {
    return filteredPlayers
      .map((p) => {
        const perf = calculatePlayerPerformance(p, filteredLogs, games, eloScores[p.id]);
        return { ...p, ...perf };
      })
      .sort((a, b) => {
        const aIsProvisional = a.plays < MIN_PLACEMENT_GAMES;
        const bIsProvisional = b.plays < MIN_PLACEMENT_GAMES;
        if (aIsProvisional && !bIsProvisional) return 1;
        if (!aIsProvisional && bIsProvisional) return -1;
        return b.elo - a.elo;
      });
  }, [filteredPlayers, filteredLogs, games, eloScores]);

  const rankedPlayerIds = useMemo(
    () => playerStats.filter((p) => p.plays > 0).map((p) => p.id),
    [playerStats]
  );

  // 6. Hero KPIs
  const kpis = useMemo(() => {
    const totalPlays = filteredLogs.length;
    const uniqueDays = new Set(filteredLogs.map((l) => l.date.slice(0, 10))).size;
    const uniqueGamesPlayed = Object.keys(filteredPlayCounts).length;

    let totalMinutes = 0;
    let weightSum = 0;
    let weightCount = 0;
    for (const l of filteredLogs) {
      const g = gameMap.get(l.gameId);
      totalMinutes += parseDurationMinutes(g?.duration);
      if (g?.weight) {
        weightSum += g.weight;
        weightCount++;
      }
    }
    const totalHours = Math.round((totalMinutes / 60) * 10) / 10;
    const avgMinutes = totalPlays > 0 ? Math.round(totalMinutes / totalPlays) : 0;
    const avgWeightPlayed = weightCount > 0 ? Math.round((weightSum / weightCount) * 100) / 100 : 0;

    const collWeightSum = games.reduce((acc, g) => acc + (g.weight || 0), 0);
    const avgCollectionWeight = games.length > 0 ? Math.round((collWeightSum / games.length) * 100) / 100 : 0;

    const ownedGames = games.filter((g) => g.status === 'Owned');
    const ownedPlayed = ownedGames.filter((g) => (filteredPlayCounts[g.id] || 0) > 0).length;

    const { hIndex, neededForNext } = calculateHIndex(filteredLogs);
    const activePlayersCount = playerStats.filter((p) => p.plays > 0).length;

    return {
      totalPlays,
      uniqueDays,
      avgPlaysPerDay: uniqueDays > 0 ? (totalPlays / uniqueDays).toFixed(1) : '0',
      totalHours,
      avgMinutes,
      uniqueGamesPlayed,
      collectionCoveragePct: games.length > 0 ? Math.round((uniqueGamesPlayed / games.length) * 100) : 0,
      ownedTotal: ownedGames.length,
      ownedPlayed,
      hIndex,
      neededForNext,
      avgWeightPlayed,
      avgCollectionWeight,
      activePlayersCount,
    };
  }, [filteredLogs, filteredPlayCounts, gameMap, games, playerStats]);

  // 7. Chart Datasets
  const monthlyTrend = useMemo(
    () => buildMonthlyTrend(filteredLogs, games, players),
    [filteredLogs, games, players]
  );

  const groupSlices = useMemo((): DonutSlice[] => {
    const counts = { Couple: 0, Family: 0, Friend: 0, Mixed: 0 };
    for (const l of periodLogs) {
      const grp = getSessionGroup(l, playerMap);
      counts[grp] += 1;
    }
    return [
      { id: 'Couple', label: 'Couple', value: counts.Couple, color: '#f43f5e' },
      { id: 'Family', label: 'Family', value: counts.Family, color: '#10b981' },
      { id: 'Friend', label: 'Friend', value: counts.Friend, color: '#3b82f6' },
      { id: 'Mixed', label: 'Mixed', value: counts.Mixed, color: '#8b5cf6' },
    ];
  }, [periodLogs, playerMap]);

  const playerCountSlices = useMemo((): DonutSlice[] => {
    const buckets: Record<string, number> = { '1P': 0, '2P': 0, '3P': 0, '4P': 0, '5P': 0, '6P+': 0 };
    for (const l of filteredLogs) {
      const n = l.players.length;
      if (n <= 1) buckets['1P']++;
      else if (n === 2) buckets['2P']++;
      else if (n === 3) buckets['3P']++;
      else if (n === 4) buckets['4P']++;
      else if (n === 5) buckets['5P']++;
      else buckets['6P+']++;
    }
    return [
      { id: '1P', label: 'Solo (1P)', value: buckets['1P'], color: '#94a3b8' },
      { id: '2P', label: '2 Players', value: buckets['2P'], color: '#f43f5e' },
      { id: '3P', label: '3 Players', value: buckets['3P'], color: '#f59e0b' },
      { id: '4P', label: '4 Players', value: buckets['4P'], color: '#10b981' },
      { id: '5P', label: '5 Players', value: buckets['5P'], color: '#3b82f6' },
      { id: '6P+', label: '6+ Players', value: buckets['6P+'], color: '#8b5cf6' },
    ];
  }, [filteredLogs]);

  const weekdayCounts = useMemo(() => {
    const arr = [0, 0, 0, 0, 0, 0, 0];
    for (const l of filteredLogs) {
      const d = new Date(l.date);
      if (!isNaN(d.getTime())) arr[d.getDay()] += 1;
    }
    return arr;
  }, [filteredLogs]);

  const weightDistribution = useMemo(
    () => buildWeightDistribution(filteredLogs, games),
    [filteredLogs, games]
  );

  const hallOfFame = useMemo(
    () => calculateHallOfFame(filteredLogs, games, filteredPlayers),
    [filteredLogs, games, filteredPlayers]
  );

  // 8. Top played games & Publication stats
  const sortedGames = useMemo(
    () =>
      [...filteredGames]
        .filter((g) => g.totalPlays > 0)
        .sort((a, b) => b.totalPlays - a.totalPlays)
        .slice(0, 10),
    [filteredGames]
  );

  const publicationStats = useMemo(() => {
    const gamesWithYear = [...filteredGames]
      .filter((g) => g.publishedYear !== undefined)
      .sort((a, b) => (a.publishedYear || 0) - (b.publishedYear || 0));

    let medianYear = 0;
    if (gamesWithYear.length > 0) {
      const mid = Math.floor(gamesWithYear.length / 2);
      medianYear =
        gamesWithYear.length % 2 === 0
          ? Math.round(((gamesWithYear[mid - 1].publishedYear || 0) + (gamesWithYear[mid].publishedYear || 0)) / 2)
          : gamesWithYear[mid].publishedYear || 0;
    }

    const groupedDecades: Record<string, number> = {};
    gamesWithYear.forEach((g) => {
      if (g.publishedYear) {
        if (g.publishedYear < 1980) {
          groupedDecades['Before 1980s'] = (groupedDecades['Before 1980s'] || 0) + 1;
        } else {
          const decade = Math.floor(g.publishedYear / 10) * 10;
          groupedDecades[`${decade}s`] = (groupedDecades[`${decade}s`] || 0) + 1;
        }
      }
    });

    const decades = Object.entries(groupedDecades)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => {
        if (a.label === 'Before 1980s') return -1;
        if (b.label === 'Before 1980s') return 1;
        return a.label.localeCompare(b.label);
      });

    return {
      medianYear,
      oldestGame: gamesWithYear[0],
      newestGame: gamesWithYear[gamesWithYear.length - 1],
      decades,
      maxDecadeCount: Math.max(...decades.map((d) => d.count), 1),
    };
  }, [filteredGames]);

  return (
    <div className="space-y-8">
      {/* Header & Global Filters */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-bold text-surface-900 dark:text-white">Statistics &amp; Insights</h2>
          <p className="text-surface-500">Interactive analytics across your tabletop sessions, players, and collection</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Period Filter */}
          <div className="flex bg-surface-100 dark:bg-surface-800 p-1 rounded-xl border border-surface-200 dark:border-surface-700 text-xs font-semibold">
            {[
              { id: 'all', label: 'All Time' },
              ...availableYears.map((y) => ({ id: y, label: y })),
              { id: '90d', label: '90d' },
              { id: '30d', label: '30d' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriodFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  periodFilter === opt.id
                    ? 'bg-white dark:bg-surface-700 text-primary-600 dark:text-primary-400 shadow-xs'
                    : 'text-surface-500 hover:text-surface-700 dark:hover:text-surface-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Group Filter */}
          <div className="flex bg-surface-100 dark:bg-surface-800 p-1 rounded-xl border border-surface-200 dark:border-surface-700 text-xs font-semibold">
            {(['All', 'Family', 'Friend', 'Couple'] as const).map((group) => (
              <button
                key={group}
                type="button"
                onClick={() => setGroupFilter(group)}
                className={`px-3.5 py-1.5 rounded-lg transition-all ${
                  groupFilter === group
                    ? 'bg-white dark:bg-surface-700 text-primary-600 dark:text-primary-400 shadow-xs'
                    : 'text-surface-500 hover:text-surface-700 dark:hover:text-surface-300'
                }`}
              >
                {group}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Hero KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="card p-4 border-t-4 border-t-primary-500">
          <div className="flex items-center justify-between text-surface-400 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Plays</span>
            <Gamepad2 size={15} className="text-primary-500" />
          </div>
          <p className="text-2xl font-display font-bold text-surface-900 dark:text-white">{kpis.totalPlays}</p>
          <p className="text-[11px] text-surface-500 mt-1">
            {kpis.uniqueDays} days · {kpis.avgPlaysPerDay}/day
          </p>
        </div>

        <div className="card p-4 border-t-4 border-t-amber-500">
          <div className="flex items-center justify-between text-surface-400 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider">Est. Time</span>
            <Clock size={15} className="text-amber-500" />
          </div>
          <p className="text-2xl font-display font-bold text-surface-900 dark:text-white">{kpis.totalHours}h</p>
          <p className="text-[11px] text-surface-500 mt-1">~{kpis.avgMinutes}m avg/session</p>
        </div>

        <div className="card p-4 border-t-4 border-t-emerald-500">
          <div className="flex items-center justify-between text-surface-400 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider">Unique Games</span>
            <Layers size={15} className="text-emerald-500" />
          </div>
          <p className="text-2xl font-display font-bold text-surface-900 dark:text-white">{kpis.uniqueGamesPlayed}</p>
          <p className="text-[11px] text-surface-500 mt-1">
            {kpis.collectionCoveragePct}% of library ({kpis.ownedPlayed}/{kpis.ownedTotal} owned)
          </p>
        </div>

        <div
          className="card p-4 border-t-4 border-t-rose-500"
          title={`At least ${kpis.hIndex} games played ${kpis.hIndex}+ times. Need ${kpis.neededForNext} more plays to reach H-Index ${kpis.hIndex + 1}.`}
        >
          <div className="flex items-center justify-between text-surface-400 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider">H-Index</span>
            <Hash size={15} className="text-rose-500" />
          </div>
          <p className="text-2xl font-display font-bold text-surface-900 dark:text-white">{kpis.hIndex}</p>
          <p className="text-[11px] text-surface-500 mt-1">
            +{kpis.neededForNext} plays for H-{kpis.hIndex + 1}
          </p>
        </div>

        <div className="card p-4 border-t-4 border-t-indigo-500">
          <div className="flex items-center justify-between text-surface-400 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider">Avg Weight</span>
            <BrainCircuit size={15} className="text-indigo-500" />
          </div>
          <p className="text-2xl font-display font-bold text-surface-900 dark:text-white">
            {kpis.avgWeightPlayed > 0 ? kpis.avgWeightPlayed.toFixed(2) : '-'}
          </p>
          <p className="text-[11px] text-surface-500 mt-1">Library avg {kpis.avgCollectionWeight.toFixed(2)}</p>
        </div>

        <div className="card p-4 border-t-4 border-t-teal-500">
          <div className="flex items-center justify-between text-surface-400 mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider">Active Players</span>
            <Users size={15} className="text-teal-500" />
          </div>
          <p className="text-2xl font-display font-bold text-surface-900 dark:text-white">{kpis.activePlayersCount}</p>
          <p className="text-[11px] text-surface-500 mt-1">of {filteredPlayers.length} tracked</p>
        </div>
      </div>

      {/* Monthly Trend + Group Share */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <MonthlyTrendChart data={monthlyTrend} showGroupStack={groupFilter === 'All'} />
        </div>
        <DonutChart
          title="Sessions by Group"
          subtitle={periodFilter === 'all' ? 'All-time group mix' : `Filtered period (${periodFilter})`}
          icon={<PieChart className="text-rose-500" size={20} />}
          slices={groupSlices}
          centerLabel="Sessions"
        />
      </div>

      {/* Activity Calendar Heatmap */}
      <ActivityHeatmap logs={filteredLogs} games={games} />

      {/* Distribution Trio: Player Count, Day of Week, Weight Profile */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <DonutChart
          title="Table Size"
          subtitle="Players per session"
          icon={<Users className="text-sky-500" size={20} />}
          slices={playerCountSlices}
          centerLabel="Plays"
        />
        <WeekdayRhythmChart counts={weekdayCounts} />
        <WeightDistributionChart buckets={weightDistribution} />
      </div>

      {/* ELO Trajectory Chart */}
      <EloHistoryChart history={eloHistory} players={filteredPlayers} rankedPlayerIds={rankedPlayerIds} />

      {/* Player Rankings Leaderboard */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <Trophy className="text-amber-500" size={22} />
          <h3 className="text-xl font-bold font-display">Player Rankings</h3>
        </div>

        <div className="bg-white dark:bg-surface-800 rounded-2xl border border-surface-200 dark:border-surface-700 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-surface-100 dark:border-surface-700 bg-surface-50/50 dark:bg-surface-800/50">
                  <th className="px-5 py-4 text-xs font-bold text-surface-500 uppercase tracking-wider w-16 text-center">Rank</th>
                  <th className="px-5 py-4 text-xs font-bold text-surface-500 uppercase tracking-wider">Player</th>
                  <th className="px-5 py-4 text-xs font-bold text-surface-500 uppercase tracking-wider text-center">ELO Rating</th>
                  <th className="px-5 py-4 text-xs font-bold text-surface-500 uppercase tracking-wider">Win Rate</th>
                  <th className="px-5 py-4 text-xs font-bold text-surface-500 uppercase tracking-wider hidden sm:table-cell text-center">Streak</th>
                  <th className="px-5 py-4 text-xs font-bold text-surface-500 uppercase tracking-wider hidden md:table-cell">Favorite / Best</th>
                  <th className="px-5 py-4 text-xs font-bold text-surface-500 uppercase tracking-wider text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-100 dark:divide-surface-700">
                {playerStats.map((stat, index) => {
                  const eloDelta = stat.elo - 1200;
                  return (
                    <tr
                      key={stat.id}
                      onClick={() => setSelectedPlayerId(stat.id)}
                      className="group hover:bg-surface-50 dark:hover:bg-surface-700/50 transition-colors cursor-pointer"
                    >
                      <td className="px-5 py-4 text-center">
                        <div
                          className={`
                            inline-flex items-center justify-center w-8 h-8 rounded-full font-bold text-sm
                            ${
                              stat.plays < MIN_PLACEMENT_GAMES
                                ? 'bg-surface-100 dark:bg-surface-800 text-surface-400 border border-surface-200 dark:border-surface-700 border-dashed'
                                : index === 0
                                ? 'bg-amber-100 text-amber-600 border border-amber-200'
                                : index === 1
                                ? 'bg-slate-100 text-slate-500 border border-slate-200'
                                : index === 2
                                ? 'bg-orange-100 text-orange-600 border border-orange-200'
                                : 'text-surface-400'
                            }
                          `}
                        >
                          {stat.plays < MIN_PLACEMENT_GAMES ? '-' : index + 1}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 border-2 border-surface-100 dark:border-surface-700">
                            {stat.imageUrl ? (
                              <img src={stat.imageUrl} alt={stat.name} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full bg-surface-200 flex items-center justify-center">
                                <Medal className="text-surface-400" size={18} />
                              </div>
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-surface-900 dark:text-white group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors">
                              {stat.name}
                            </div>
                            <div className="text-xs text-surface-500">
                              <span className="font-medium text-primary-600 dark:text-primary-400">{stat.title}</span>
                              <span className="mx-1.5 opacity-50">•</span>
                              {stat.group}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-center">
                        <div className="flex flex-col items-center">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-lg font-bold ${
                                stat.plays < MIN_PLACEMENT_GAMES
                                  ? 'text-surface-400'
                                  : 'text-primary-600 dark:text-primary-400'
                              }`}
                            >
                              {stat.elo}
                            </span>
                            {stat.plays > 0 && eloDelta !== 0 && (
                              <span
                                className={`inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                                  eloDelta > 0
                                    ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'
                                    : 'bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {eloDelta > 0 ? <TrendingUp size={10} className="mr-0.5" /> : <TrendingDown size={10} className="mr-0.5" />}
                                {eloDelta > 0 ? `+${eloDelta}` : eloDelta}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-surface-400 uppercase tracking-wider font-medium">
                            {stat.plays < MIN_PLACEMENT_GAMES ? 'Provisional' : 'Rating'}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3 min-w-[120px]">
                          <div className="flex-1 h-2 bg-surface-100 dark:bg-surface-700 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary-500 transition-all duration-500"
                              style={{ width: `${stat.winRate}%` }}
                            />
                          </div>
                          <span className="text-sm font-bold text-surface-700 dark:text-surface-300 w-10 text-right">
                            {stat.winRate}%
                          </span>
                        </div>
                        <div className="text-[10px] text-surface-400 mt-0.5">
                          {stat.wins}W / {stat.plays}P
                        </div>
                      </td>
                      <td className="px-5 py-4 hidden sm:table-cell text-center">
                        {stat.bestWinStreak > 0 ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 dark:text-orange-400">
                              <Flame size={12} /> {stat.bestWinStreak}W
                            </span>
                            <span className="text-[10px] text-surface-400">
                              {stat.currentWinStreak > 0 ? `Now ${stat.currentWinStreak}W` : 'Best'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-surface-400">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4 hidden md:table-cell">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1.5 overflow-hidden">
                            <Gamepad2 size={12} className="text-surface-400 shrink-0" />
                            <span
                              className="text-xs text-surface-600 dark:text-surface-400 truncate max-w-[150px]"
                              title={`Favorite: ${stat.favoriteGameTitle}`}
                            >
                              {stat.favoriteGameTitle || '—'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 overflow-hidden">
                            <Award size={12} className="text-surface-400 shrink-0" />
                            <span
                              className="text-xs text-surface-600 dark:text-surface-400 truncate max-w-[150px]"
                              title={`Best: ${stat.bestGameTitle}`}
                            >
                              {stat.bestGameTitle || '—'}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <ChevronRight className="inline-block text-surface-300 group-hover:text-primary-500 transition-colors" size={20} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Head-to-Head Matrix */}
      <HeadToHeadMatrix
        players={filteredPlayers}
        logs={filteredLogs}
        onSelectPlayer={(id) => setSelectedPlayerId(id)}
      />

      {/* Hall of Fame Records */}
      <HallOfFameGrid
        records={hallOfFame}
        onSelectGame={(id) => setSelectedGameId(id)}
        onSelectPlayer={(id) => setSelectedPlayerId(id)}
      />

      {/* Most Played Games + Publication Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Most Played Games with Box Art, Hours & H-Index Cutoff */}
        <div className="card p-6">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div className="flex items-center gap-2">
              <Gamepad2 className="text-primary-500" size={20} />
              <div>
                <h3 className="text-lg font-bold font-display leading-tight">Most Played Games</h3>
                <p className="text-xs text-surface-500">Click any game to inspect play history</p>
              </div>
            </div>
            {kpis.hIndex > 0 && (
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-800/50">
                H-Index: {kpis.hIndex}
              </span>
            )}
          </div>

          <div className="space-y-3">
            {sortedGames.map((game, i) => {
              const maxPlays = sortedGames[0]?.totalPlays || 1;
              const width = Math.max(6, (game.totalPlays / maxPlays) * 100);
              const estHours = Math.round((game.totalPlays * parseDurationMinutes(game.duration)) / 6) / 10;
              const inHIndex = i < kpis.hIndex;

              const gameLogs = filteredLogs.filter((l) => l.gameId === game.id);
              const winCounts: Record<string, number> = {};
              gameLogs.forEach((log) => {
                log.winnerIds.forEach((id) => {
                  winCounts[id] = (winCounts[id] || 0) + 1;
                });
              });

              let maxWins = 0;
              Object.values(winCounts).forEach((count) => {
                if (count > maxWins) maxWins = count;
              });

              const topPlayers =
                maxWins > 0
                  ? Object.entries(winCounts)
                      .filter(([, count]) => count === maxWins)
                      .map(([id]) => playerMap.get(id))
                      .filter(Boolean)
                  : [];

              return (
                <div key={game.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedGameId(game.id)}
                    className="w-full text-left group p-2 rounded-xl hover:bg-surface-50 dark:hover:bg-surface-700/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 mb-1.5">
                      <span
                        className={`w-5 text-xs font-bold text-center shrink-0 ${
                          inHIndex ? 'text-rose-500' : 'text-surface-400'
                        }`}
                      >
                        {i + 1}
                      </span>
                      {game.imageUrl ? (
                        <img
                          src={game.imageUrl}
                          alt={game.title}
                          className="w-8 h-8 rounded-lg object-cover shrink-0 border border-surface-200 dark:border-surface-700"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-surface-100 dark:bg-surface-700 flex items-center justify-center shrink-0">
                          <Gamepad2 size={14} className="text-surface-400" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-surface-900 dark:text-surface-100 group-hover:text-primary-600 dark:group-hover:text-primary-400 truncate">
                            {game.title}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-bold text-surface-800 dark:text-surface-200">
                              {game.totalPlays}x
                            </span>
                            <span className="text-[11px] text-surface-400">~{estHours}h</span>
                            <div className="flex -space-x-1.5">
                              {topPlayers.map((p, pIdx) => (
                                <div
                                  key={p!.id}
                                  className="w-5 h-5 rounded-full border-2 border-white dark:border-surface-800 bg-amber-50 dark:bg-amber-900/30 flex items-center justify-center shrink-0 overflow-hidden"
                                  title={`Top winner: ${p!.name} (${maxWins}W)`}
                                  style={{ zIndex: topPlayers.length - pIdx }}
                                >
                                  {p!.imageUrl ? (
                                    <img src={p!.imageUrl} alt={p!.name} className="w-full h-full object-cover" />
                                  ) : (
                                    <span className="text-[9px] font-bold text-amber-600">
                                      {p!.name.charAt(0).toUpperCase()}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                        <div className="w-full bg-surface-100 dark:bg-surface-900/60 rounded-full h-1.5 mt-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              i === 0
                                ? 'bg-gradient-to-r from-primary-500 to-indigo-500'
                                : inHIndex
                                ? 'bg-primary-400 dark:bg-primary-500/80'
                                : 'bg-surface-300 dark:bg-surface-600'
                            }`}
                            style={{ width: `${width}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </button>
                  {kpis.hIndex > 0 && i === kpis.hIndex - 1 && i < sortedGames.length - 1 && (
                    <div className="flex items-center gap-2 my-1.5 px-2">
                      <div className="flex-1 h-px border-t border-dashed border-rose-300 dark:border-rose-700" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
                        H-Index ({kpis.hIndex}) Cutoff
                      </span>
                      <div className="flex-1 h-px border-t border-dashed border-rose-300 dark:border-rose-700" />
                    </div>
                  )}
                </div>
              );
            })}

            {sortedGames.length === 0 && (
              <p className="text-center text-surface-400 py-8 text-sm">No plays recorded in this filter</p>
            )}
          </div>
        </div>

        {/* Publication Timeline & Collection Age */}
        <div className="space-y-6">
          <div className="card p-6">
            <div className="flex items-center gap-2 mb-5">
              <History className="text-primary-500" size={20} />
              <div>
                <h3 className="text-lg font-bold font-display leading-tight">Publication Timeline</h3>
                <p className="text-xs text-surface-500">Release decades across {filteredGames.length} titles</p>
              </div>
            </div>

            <div className="space-y-3.5">
              {publicationStats.decades.map(({ label, count }) => (
                <div key={label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-surface-700 dark:text-surface-300">{label}</span>
                    <span className="text-surface-500">{count} games</span>
                  </div>
                  <div className="w-full bg-surface-100 dark:bg-surface-900/60 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-primary-500 h-full rounded-full transition-all duration-700"
                      style={{ width: `${(count / publicationStats.maxDecadeCount) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
              {publicationStats.decades.length === 0 && (
                <p className="text-center text-surface-400 py-4 text-sm">No publication data available</p>
              )}
            </div>
          </div>

          <div className="card p-6 border-t-4 border-t-primary-500">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-primary-50 dark:bg-primary-900/30 rounded-lg text-primary-600 dark:text-primary-400">
                <Calendar size={18} />
              </div>
              <h4 className="font-bold">Collection Age</h4>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <p className="text-[10px] text-surface-500 uppercase tracking-wider mb-1">Median Year</p>
                <p className="text-2xl font-display font-bold text-surface-900 dark:text-white">
                  {publicationStats.medianYear || '-'}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-surface-500 uppercase mb-1">Oldest</p>
                <p className="text-lg font-bold text-surface-900 dark:text-white">
                  {publicationStats.oldestGame?.publishedYear || '-'}
                </p>
                <p className="text-[11px] text-surface-400 truncate" title={publicationStats.oldestGame?.title}>
                  {publicationStats.oldestGame?.title || '—'}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-surface-500 uppercase mb-1">Newest</p>
                <p className="text-lg font-bold text-surface-900 dark:text-white">
                  {publicationStats.newestGame?.publishedYear || '-'}
                </p>
                <p className="text-[11px] text-surface-400 truncate" title={publicationStats.newestGame?.title}>
                  {publicationStats.newestGame?.title || '—'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Player Details Modal */}
      {selectedPlayerId && (
        <PlayerDetailsModal playerId={selectedPlayerId} onClose={() => setSelectedPlayerId(null)} />
      )}

      {/* Game History Modal */}
      {selectedGameId && (
        <GameHistoryModal gameId={selectedGameId} onClose={() => setSelectedGameId(null)} />
      )}
    </div>
  );
}
