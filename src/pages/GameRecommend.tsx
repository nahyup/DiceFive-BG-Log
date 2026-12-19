import { useState, useMemo } from 'react';
import { useBoardGameStore, getGamePlayCounts, type Game } from '../store/useBoardGameStore';
import { calculateEloScores, parseDurationMinutes } from '../lib/statsUtils';
import GameHistoryModal from '../components/GameHistoryModal';
import {
  Users,
  Swords,
  History,
  Compass,
  Crown,
  Zap,
  ChevronRight,
  Dices,
  Info,
  Sparkles,
  Shuffle,
  Clock,
  BrainCircuit,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react';
import { formatDistanceToNow, subDays, isBefore } from 'date-fns';

type RecommendationCategory = {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  color: string;
  games: { game: Game; reason: string }[];
};

function gameSupportsPlayerCount(playersStr: string, count: number): boolean {
  if (count <= 0) return true;
  const match = (playersStr || '').trim().match(/^(\d+)(?:\s*[-–~]\s*(\d+))?/);
  if (!match) return true;
  const min = Number(match[1]);
  const max = match[2] ? Number(match[2]) : min;
  return count >= min && count <= max;
}

function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = seed + 17;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export default function GameRecommend() {
  const { games, players, logs } = useBoardGameStore();
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [maxDuration, setMaxDuration] = useState<'any' | '30' | '60' | '120'>('any');
  const [weightTier, setWeightTier] = useState<'any' | 'light' | 'medium' | 'heavy'>('any');
  const [ownershipFilter, setOwnershipFilter] = useState<'any' | 'owned' | 'available'>('available');
  const [shuffleSeed, setShuffleSeed] = useState(1);
  const [pickedGameId, setPickedGameId] = useState<string | null>(null);
  const [viewingGameId, setViewingGameId] = useState<string | null>(null);

  const eloScores = useMemo(() => calculateEloScores(players, logs, games), [players, logs, games]);
  const playCounts = useMemo(() => getGamePlayCounts(logs), [logs]);

  const togglePlayer = (id: string) => {
    setSelectedPlayerIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
    setPickedGameId(null);
  };

  const applyGroupPreset = (groupName: 'Couple' | 'Family' | 'Friend') => {
    const ids = players.filter((p) => p.group === groupName).map((p) => p.id);
    setSelectedPlayerIds(ids);
    setPickedGameId(null);
  };

  // Eligible games matching player count + duration + weight + ownership
  const eligibleGames = useMemo(() => {
    const count = selectedPlayerIds.length;
    return games.filter((g) => {
      if (count > 0 && !gameSupportsPlayerCount(g.players, count)) return false;

      if (ownershipFilter === 'owned' && g.status !== 'Owned') return false;
      if (ownershipFilter === 'available' && g.status !== 'Owned' && g.status !== 'Owned by Friends') return false;

      if (maxDuration !== 'any') {
        const mins = parseDurationMinutes(g.duration);
        if (mins > Number(maxDuration)) return false;
      }

      if (weightTier === 'light' && g.weight >= 2.0) return false;
      if (weightTier === 'medium' && (g.weight < 2.0 || g.weight >= 3.2)) return false;
      if (weightTier === 'heavy' && g.weight < 3.2) return false;

      return true;
    });
  }, [games, selectedPlayerIds.length, maxDuration, weightTier, ownershipFilter]);

  const pickedGame = useMemo(
    () => (pickedGameId ? eligibleGames.find((g) => g.id === pickedGameId) || null : null),
    [pickedGameId, eligibleGames]
  );

  const handleRandomPick = () => {
    if (eligibleGames.length === 0) return;
    const nextSeed = shuffleSeed + 1;
    setShuffleSeed(nextSeed);
    const shuffled = seededShuffle(eligibleGames, nextSeed);
    const next = shuffled.find((g) => g.id !== pickedGameId) || shuffled[0];
    setPickedGameId(next.id);
  };

  const recommendations = useMemo((): RecommendationCategory[] => {
    if (selectedPlayerIds.length === 0) return [];

    const latestLogDate =
      logs.length > 0 ? new Date(Math.max(...logs.map((l) => new Date(l.date).getTime()))) : new Date(0);
    const longTimeAgo = subDays(latestLogDate, 30);

    // 1. Settling Scores: Close ELO/Results
    const settlingScores: { game: Game; reason: string }[] = [];
    eligibleGames.forEach((game) => {
      const gameLogs = logs.filter(
        (l) =>
          l.gameId === game.id &&
          selectedPlayerIds.every((id) => l.players.some((ps) => ps.playerId === id))
      );

      if (gameLogs.length >= 2) {
        const groupElos = selectedPlayerIds.map((id) => eloScores[id] ?? 1200);
        const gap = Math.max(...groupElos) - Math.min(...groupElos);
        if (gap < 80) {
          settlingScores.push({
            game,
            reason: `Tight rivalry! ELO spread for this group is only ${gap} pts across ${gameLogs.length} plays.`,
          });
        }
      }
    });

    // 2. Shelf of Shame: Owned & Never Played (fits exact player count!)
    const shelfOfShame: { game: Game; reason: string }[] = seededShuffle(
      eligibleGames.filter((g) => g.status === 'Owned' && (playCounts[g.id] || 0) === 0),
      shuffleSeed + 13
    ).map((game) => ({
      game,
      reason: `Unplayed owned gem! Fits ${selectedPlayerIds.length}P perfectly (${game.players}P · ~${game.duration}m).`,
    }));

    // 3. Forgotten Gems: Not played in >30 days
    const forgottenGems: { game: Game; reason: string }[] = [];
    eligibleGames.forEach((game) => {
      const gameLogs = logs
        .filter(
          (l) =>
            l.gameId === game.id &&
            selectedPlayerIds.every((id) => l.players.some((ps) => ps.playerId === id))
        )
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

      if (gameLogs.length > 0) {
        const lastPlay = new Date(gameLogs[0].date);
        if (isBefore(lastPlay, longTimeAgo)) {
          forgottenGems.push({
            game,
            reason: `Last played ${formatDistanceToNow(lastPlay, { addSuffix: true })} by this group.`,
          });
        }
      }
    });

    // 4. Dethrone the Champ: One player is dominating
    const dethroneTheChamp: { game: Game; reason: string }[] = [];
    eligibleGames.forEach((game) => {
      const gameLogs = logs.filter(
        (l) =>
          l.gameId === game.id &&
          selectedPlayerIds.every((id) => l.players.some((ps) => ps.playerId === id))
      );

      if (gameLogs.length >= 3) {
        const winCounts: Record<string, number> = {};
        gameLogs.forEach((log) => {
          log.winnerIds.forEach((id) => {
            if (selectedPlayerIds.includes(id)) {
              winCounts[id] = (winCounts[id] || 0) + 1;
            }
          });
        });

        const sortedWinners = Object.entries(winCounts).sort((a, b) => b[1] - a[1]);
        if (sortedWinners.length > 0 && sortedWinners[0][1] >= gameLogs.length * 0.6) {
          const champName = players.find((p) => p.id === sortedWinners[0][0])?.name || 'Someone';
          dethroneTheChamp.push({
            game,
            reason: `${champName} has won ${Math.round((sortedWinners[0][1] / gameLogs.length) * 100)}% of sessions (${sortedWinners[0][1]}/${gameLogs.length}). Time for a rematch?`,
          });
        }
      }
    });

    // 5. Uncharted Territory: Played before elsewhere or never by this specific combo
    const unchartedTerritory: { game: Game; reason: string }[] = seededShuffle(
      eligibleGames.filter((game) => {
        const hasPlayedTogether = logs.some(
          (l) =>
            l.gameId === game.id &&
            selectedPlayerIds.every((id) => l.players.some((ps) => ps.playerId === id))
        );
        return !hasPlayedTogether && (playCounts[game.id] || 0) > 0;
      }),
      shuffleSeed + 29
    ).map((game) => ({
      game,
      reason: `Played ${playCounts[game.id]}x overall, but never with this exact group!`,
    }));

    // 6. Quick Pick-me-ups: Fast & light games
    const quickPicks: { game: Game; reason: string }[] = seededShuffle(
      eligibleGames.filter((g) => {
        const mins = parseDurationMinutes(g.duration);
        return mins > 0 && mins <= 45 && g.weight < 2.5;
      }),
      shuffleSeed + 41
    ).map((game) => ({
      game,
      reason: `Quick filler (~${game.duration}m · Weight ${game.weight}) that supports ${selectedPlayerIds.length}P.`,
    }));

    return [
      {
        id: 'settling',
        title: 'Settling Scores',
        description: 'Tight competitive matchups for this group.',
        icon: Swords,
        color: 'text-rose-500 bg-rose-50 dark:bg-rose-900/20',
        games: settlingScores.slice(0, 3),
      },
      {
        id: 'shelf',
        title: 'Shelf of Shame',
        description: `Owned unplayed titles that fit ${selectedPlayerIds.length} players.`,
        icon: Sparkles,
        color: 'text-violet-500 bg-violet-50 dark:bg-violet-900/20',
        games: shelfOfShame.slice(0, 3),
      },
      {
        id: 'forgotten',
        title: 'Forgotten Gems',
        description: 'Bring these classics back to the table.',
        icon: History,
        color: 'text-indigo-500 bg-indigo-50 dark:bg-indigo-900/20',
        games: forgottenGems.slice(0, 3),
      },
      {
        id: 'dethrone',
        title: 'Dethrone the Champ',
        description: 'Challenge the dominant champion of these games.',
        icon: Crown,
        color: 'text-amber-500 bg-amber-50 dark:bg-amber-900/20',
        games: dethroneTheChamp.slice(0, 3),
      },
      {
        id: 'uncharted',
        title: 'Fresh for This Group',
        description: 'Tested games this specific lineup has never played together.',
        icon: Compass,
        color: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-900/20',
        games: unchartedTerritory.slice(0, 3),
      },
      {
        id: 'quick',
        title: 'Quick Pick-me-ups',
        description: 'Light and fast-paced fillers under 45 minutes.',
        icon: Zap,
        color: 'text-sky-500 bg-sky-50 dark:bg-sky-900/20',
        games: quickPicks.slice(0, 3),
      },
    ].filter((cat) => cat.games.length > 0);
  }, [eligibleGames, players, logs, selectedPlayerIds, eloScores, playCounts, shuffleSeed]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-display font-bold text-surface-900 dark:text-white">Smart Recommendations</h2>
          <p className="text-surface-500 text-sm">
            Player-count-aware suggestions tailored to your table, time budget, and play history
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShuffleSeed((s) => s + 1)}
            disabled={selectedPlayerIds.length === 0}
            className="btn btn-secondary text-xs"
          >
            <Shuffle size={14} /> Shuffle
          </button>
          <button
            type="button"
            onClick={handleRandomPick}
            disabled={eligibleGames.length === 0}
            className="btn btn-primary text-xs"
          >
            <Dices size={15} /> Pick 1 for Us! ({eligibleGames.length})
          </button>
        </div>
      </div>

      {/* Player Selection + Presets + Constraints */}
      <section className="card p-6 bg-white dark:bg-surface-800 space-y-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <label className="text-xs font-bold text-surface-500 uppercase tracking-widest">
              Who&apos;s playing? {selectedPlayerIds.length > 0 && `(${selectedPlayerIds.length}P selected)`}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['Couple', 'Family', 'Friend'] as const).map((grp) => (
                <button
                  key={grp}
                  type="button"
                  onClick={() => applyGroupPreset(grp)}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-surface-100 dark:bg-surface-700/70 hover:bg-primary-50 dark:hover:bg-primary-900/30 hover:text-primary-600 dark:hover:text-primary-300 transition-colors"
                >
                  {grp}
                </button>
              ))}
              {selectedPlayerIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlayerIds([]);
                    setPickedGameId(null);
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {players.map((player) => (
              <button
                key={player.id}
                type="button"
                onClick={() => togglePlayer(player.id)}
                className={`group flex items-center gap-2.5 p-1 pr-3.5 rounded-full border-2 transition-all duration-200 cursor-pointer ${
                  selectedPlayerIds.includes(player.id)
                    ? 'bg-primary-50 border-primary-500 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 shadow-xs'
                    : 'bg-white dark:bg-surface-900 border-surface-200 dark:border-surface-700 text-surface-600 dark:text-surface-400 hover:border-surface-300 dark:hover:border-surface-500'
                }`}
              >
                <div className="w-7 h-7 rounded-full overflow-hidden border border-white dark:border-surface-800 shadow-2xs shrink-0">
                  {player.imageUrl ? (
                    <img src={player.imageUrl} alt={player.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full bg-surface-100 flex items-center justify-center">
                      <Users size={13} className="text-surface-400" />
                    </div>
                  )}
                </div>
                <span className="font-bold text-xs">{player.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Constraint Filters */}
        <div className="pt-4 border-t border-surface-100 dark:border-surface-700 flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-surface-500 uppercase tracking-wider">
            <SlidersHorizontal size={13} /> Filters:
          </span>

          <div className="flex items-center gap-1.5">
            <Clock size={13} className="text-surface-400" />
            {(
              [
                { id: 'any', label: 'Any Time' },
                { id: '30', label: '≤30m' },
                { id: '60', label: '≤60m' },
                { id: '120', label: '≤2h' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMaxDuration(opt.id)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                  maxDuration === opt.id
                    ? 'bg-primary-600 text-white'
                    : 'bg-surface-100 dark:bg-surface-700/60 text-surface-600 dark:text-surface-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <BrainCircuit size={13} className="text-surface-400" />
            {(
              [
                { id: 'any', label: 'Any Weight' },
                { id: 'light', label: 'Light' },
                { id: 'medium', label: 'Medium' },
                { id: 'heavy', label: 'Heavy' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setWeightTier(opt.id)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                  weightTier === opt.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-surface-100 dark:bg-surface-700/60 text-surface-600 dark:text-surface-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'available', label: 'Owned + Friends' },
                { id: 'owned', label: 'Owned Only' },
                { id: 'any', label: 'All Library' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOwnershipFilter(opt.id)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                  ownershipFilter === opt.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-surface-100 dark:bg-surface-700/60 text-surface-600 dark:text-surface-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {selectedPlayerIds.length === 0 && (
          <div className="flex items-center gap-3 p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-900/30 rounded-2xl text-amber-700 dark:text-amber-400 text-sm">
            <Info size={18} className="shrink-0" />
            <p>
              Select players (or click a group preset) to filter by exact player count and unlock tailored recommendations — or press <strong>Pick 1 for Us!</strong> anytime.
            </p>
          </div>
        )}
      </section>

      {/* Random Pick Spotlight */}
      {pickedGame && (
        <div
          onClick={() => setViewingGameId(pickedGame.id)}
          className="card p-5 bg-gradient-to-r from-primary-600 via-indigo-600 to-violet-600 text-white border-none shadow-lg cursor-pointer hover:brightness-105 transition-all"
        >
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <img
              src={pickedGame.imageUrl}
              alt={pickedGame.title}
              className="w-20 h-20 rounded-2xl object-cover border-2 border-white/30 shadow-md shrink-0"
            />
            <div className="flex-1 text-center sm:text-left min-w-0">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest bg-white/20 px-2.5 py-0.5 rounded-full">
                <Dices size={11} /> Tonight&apos;s Pick
              </span>
              <h3 className="text-2xl font-display font-bold mt-1 truncate">{pickedGame.title}</h3>
              {pickedGame.subtitle && <p className="text-sm text-white/80">{pickedGame.subtitle}</p>}
              <p className="text-xs text-white/80 mt-1">
                {pickedGame.players} players • {pickedGame.duration}m • Weight {pickedGame.weight} •{' '}
                {playCounts[pickedGame.id] || 0} plays
              </p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleRandomPick();
              }}
              className="px-4 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-bold inline-flex items-center gap-1.5 backdrop-blur shrink-0"
            >
              <Shuffle size={14} /> Spin Again
            </button>
          </div>
        </div>
      )}

      {/* Categories */}
      {selectedPlayerIds.length > 0 && recommendations.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {recommendations.map((cat) => {
            const Icon = cat.icon;
            return (
              <div key={cat.id} className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-xl ${cat.color}`}>
                    <Icon size={20} />
                  </div>
                  <div>
                    <h3 className="font-bold text-surface-900 dark:text-white leading-tight">{cat.title}</h3>
                    <p className="text-xs text-surface-500 font-medium">{cat.description}</p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {cat.games.map(({ game, reason }) => (
                    <button
                      key={game.id}
                      type="button"
                      onClick={() => setViewingGameId(game.id)}
                      className="w-full text-left group flex items-center gap-4 p-3 bg-white dark:bg-surface-800 rounded-2xl border border-surface-200 dark:border-surface-700 shadow-sm hover:shadow-md hover:border-primary-300 dark:hover:border-primary-700 transition-all duration-200 cursor-pointer"
                    >
                      <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 border border-surface-100 dark:border-surface-700 group-hover:scale-105 transition-transform">
                        <img src={game.imageUrl} alt={game.title} className="w-full h-full object-cover" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-surface-900 dark:text-white truncate group-hover:text-primary-600 dark:group-hover:text-primary-400">
                          {game.title}
                        </h4>
                        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-tight text-surface-400 mt-0.5">
                          <span>{game.players}P</span>
                          <span>•</span>
                          <span>{game.duration}m</span>
                          <span>•</span>
                          <span className="text-primary-500">W {game.weight}</span>
                        </div>
                        <p className="text-xs text-surface-600 dark:text-surface-400 line-clamp-2 mt-1 italic">
                          &quot;{reason}&quot;
                        </p>
                      </div>
                      <ChevronRight
                        size={16}
                        className="text-surface-300 group-hover:text-primary-500 transition-colors shrink-0"
                      />
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedPlayerIds.length > 0 && recommendations.length === 0 && (
        <div className="card py-16 text-center space-y-3">
          <Dices size={56} className="mx-auto text-surface-300" strokeWidth={1.25} />
          <p className="text-surface-600 dark:text-surface-300 font-semibold">
            No games match {selectedPlayerIds.length} players with the active filters.
          </p>
          <p className="text-xs text-surface-400">Try relaxing the Duration, Weight, or Ownership filter above.</p>
        </div>
      )}

      {viewingGameId && (
        <GameHistoryModal gameId={viewingGameId} onClose={() => setViewingGameId(null)} />
      )}
    </div>
  );
}
