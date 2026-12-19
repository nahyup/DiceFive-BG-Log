import { useState, useMemo, useCallback } from 'react';
import { useBoardGameStore, getGamePlayCounts, type Game } from '../store/useBoardGameStore';
import GameModal from '../components/GameModal';
import GameHistoryModal from '../components/GameHistoryModal';
import {
  Plus,
  Users,
  Clock,
  BrainCircuit,
  Trash2,
  Edit2,
  Gamepad2,
  Filter,
  ArrowUpDown,
  ExternalLink,
  LayoutGrid,
  List,
  RotateCcw,
  Search,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { getBggUrl } from '../lib/bggUtils';
import { parseDurationMinutes } from '../lib/statsUtils';

export type SortOption =
  | 'most_played'
  | 'least_played'
  | 'recently_played'
  | 'most_photos'
  | 'abc'
  | 'zyx'
  | 'published'
  | 'weight_desc'
  | 'weight_asc'
  | 'duration_asc';

const STATUS_BADGE_STYLES: Record<string, string> = {
  Owned: 'bg-emerald-500/90 text-white',
  'Owned by Friends': 'bg-teal-500/90 text-white',
  Wishlist: 'bg-violet-500/90 text-white',
  Preorder: 'bg-amber-500/90 text-white',
  None: 'bg-slate-500/90 text-white',
};

export default function GameCollection() {
  const { games, logs, deleteGame } = useBoardGameStore();
  const playCounts = useMemo(() => getGamePlayCounts(logs), [logs]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [gameToDelete, setGameToDelete] = useState<{ id: string; title: string } | null>(null);
  const [viewingHistoryGameId, setViewingHistoryGameId] = useState<string | null>(null);

  // Filter, Sort & View States
  const [playerFilter, setPlayerFilter] = useState<string>('');
  const [weightFilter, setWeightFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [playStateFilter, setPlayStateFilter] = useState<'all' | 'played' | 'unplayed'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortOption, setSortOption] = useState<SortOption>('most_played');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const markImageFailed = useCallback((url: string) => {
    setFailedImages((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  }, []);

  const hasActiveFilters = Boolean(
    playerFilter || weightFilter || statusFilter || playStateFilter !== 'all' || searchQuery.trim()
  );

  const resetFilters = () => {
    setPlayerFilter('');
    setWeightFilter('');
    setStatusFilter('');
    setPlayStateFilter('all');
    setSearchQuery('');
  };

  const handleEdit = (game: Game) => {
    setEditingGame(game);
    setIsModalOpen(true);
  };

  const handleAdd = () => {
    setEditingGame(null);
    setIsModalOpen(true);
  };

  const handleDelete = (id: string, title: string) => {
    setGameToDelete({ id, title });
  };

  const collectionStats = useMemo(() => {
    const statusCounts: Record<string, number> = {
      Owned: 0,
      'Owned by Friends': 0,
      Preorder: 0,
      Wishlist: 0,
      None: 0,
    };
    let playedTotal = 0;
    let ownedPlayed = 0;
    let weightSum = 0;

    for (const g of games) {
      const st = g.status || 'Owned';
      statusCounts[st] = (statusCounts[st] || 0) + 1;
      const played = (playCounts[g.id] || 0) > 0;
      if (played) playedTotal++;
      if (st === 'Owned' && played) ownedPlayed++;
      weightSum += g.weight || 0;
    }

    const ownedTotal = statusCounts.Owned || 0;
    return {
      statusCounts,
      playedTotal,
      unplayedTotal: games.length - playedTotal,
      ownedTotal,
      ownedPlayed,
      ownedUnplayed: ownedTotal - ownedPlayed,
      ownedPlayPct: ownedTotal > 0 ? Math.round((ownedPlayed / ownedTotal) * 100) : 0,
      avgWeight: games.length > 0 ? (weightSum / games.length).toFixed(2) : '0.00',
    };
  }, [games, playCounts]);

  const getGameImages = useCallback(
    (gameId: string, coverImage?: string) => {
      const images: string[] = [];
      if (coverImage) images.push(coverImage);

      logs.forEach((log) => {
        if (log.gameId === gameId && log.imageUrls) {
          images.push(...log.imageUrls);
        }
      });

      return images;
    },
    [logs]
  );

  const lastPlayedByGame = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of logs) {
      const ms = new Date(l.date).getTime();
      if (ms > (map.get(l.gameId) || 0)) map.set(l.gameId, ms);
    }
    return map;
  }, [logs]);

  const filteredGames = useMemo(() => {
    let result = games.filter((game) => {
      // Name / subtitle / expansion search
      let matchSearch = true;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const expMatch = (game.expansions || []).some((e) => (e.title || '').toLowerCase().includes(q));
        matchSearch =
          (game.title || '').toLowerCase().includes(q) ||
          (game.subtitle || '').toLowerCase().includes(q) ||
          expMatch;
      }

      // Play state match
      const plays = playCounts[game.id] || 0;
      let matchPlayState = true;
      if (playStateFilter === 'played') matchPlayState = plays > 0;
      else if (playStateFilter === 'unplayed') matchPlayState = plays === 0;

      // Player match
      let matchPlayer = true;
      if (playerFilter) {
        const parts = game.players.split('-');
        const min = parseInt(parts[0], 10) || 1;
        const max = parts.length > 1 ? parseInt(parts[1], 10) : min;

        if (playerFilter === '5') {
          matchPlayer = min <= 5 && max >= 5;
        } else if (playerFilter === '7+') {
          matchPlayer = max >= 7;
        } else {
          const target = parseInt(playerFilter, 10);
          matchPlayer = target >= min && target <= max;
        }
      }

      // Weight match
      let matchWeight = true;
      if (weightFilter) {
        const max = parseFloat(weightFilter);
        if (!isNaN(max)) {
          const buckets = [1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];
          const idx = buckets.findIndex((b) => b === max);
          const min = idx > 0 ? buckets[idx - 1] : 0;
          matchWeight = game.weight <= max && game.weight > min;
        }
      }

      // Status match
      let matchStatus = true;
      if (statusFilter) {
        matchStatus = (game.status || 'Owned') === statusFilter;
      }

      return matchSearch && matchPlayState && matchPlayer && matchWeight && matchStatus;
    });

    result = [...result].sort((a, b) => {
      switch (sortOption) {
        case 'most_played':
          return (playCounts[b.id] || 0) - (playCounts[a.id] || 0);
        case 'least_played':
          return (playCounts[a.id] || 0) - (playCounts[b.id] || 0);
        case 'recently_played':
          return (lastPlayedByGame.get(b.id) || 0) - (lastPlayedByGame.get(a.id) || 0);
        case 'most_photos':
          return getGameImages(b.id, b.imageUrl).length - getGameImages(a.id, a.imageUrl).length;
        case 'abc':
          return a.title.localeCompare(b.title);
        case 'zyx':
          return b.title.localeCompare(a.title);
        case 'published':
          return (b.publishedYear || 0) - (a.publishedYear || 0);
        case 'weight_desc':
          return b.weight - a.weight;
        case 'weight_asc':
          return a.weight - b.weight;
        case 'duration_asc':
          return parseDurationMinutes(a.duration) - parseDurationMinutes(b.duration);
        default:
          return 0;
      }
    });

    return result;
  }, [
    games,
    playerFilter,
    weightFilter,
    statusFilter,
    playStateFilter,
    searchQuery,
    sortOption,
    playCounts,
    lastPlayedByGame,
    getGameImages,
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-display font-bold text-surface-900 dark:text-white">Game Collection</h2>
          <p className="text-surface-500">
            {games.length} titles · Avg weight {collectionStats.avgWeight} · {collectionStats.playedTotal} played
          </p>
        </div>
        <button onClick={handleAdd} className="btn btn-primary">
          <Plus size={18} /> Add New Game
        </button>
      </div>

      {/* Collection Insights & Quick Status Pills */}
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: '', label: 'All', count: games.length },
              { key: 'Owned', label: 'Owned', count: collectionStats.statusCounts.Owned },
              { key: 'Owned by Friends', label: 'Friends', count: collectionStats.statusCounts['Owned by Friends'] },
              { key: 'Preorder', label: 'Preorder', count: collectionStats.statusCounts.Preorder },
              { key: 'Wishlist', label: 'Wishlist', count: collectionStats.statusCounts.Wishlist },
            ]
              .filter((p) => p.key === '' || p.count > 0)
              .map((pill) => (
                <button
                  key={pill.key || 'all'}
                  type="button"
                  onClick={() => setStatusFilter(pill.key)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                    statusFilter === pill.key
                      ? 'bg-primary-600 text-white shadow-xs'
                      : 'bg-surface-100 dark:bg-surface-700/60 text-surface-600 dark:text-surface-300 hover:bg-surface-200 dark:hover:bg-surface-700'
                  }`}
                >
                  {pill.label} <span className="opacity-75 ml-0.5">({pill.count})</span>
                </button>
              ))}
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All', icon: null },
                { id: 'played', label: `Played (${collectionStats.playedTotal})`, icon: CheckCircle2 },
                { id: 'unplayed', label: `Unplayed (${collectionStats.unplayedTotal})`, icon: Sparkles },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPlayStateFilter(opt.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                    playStateFilter === opt.id
                      ? 'bg-amber-50 dark:bg-amber-900/30 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                      : 'bg-white dark:bg-surface-800 border-surface-200 dark:border-surface-700 text-surface-500 hover:text-surface-800 dark:hover:text-surface-200'
                  }`}
                >
                  {Icon && <Icon size={12} />}
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Owned Play-Through Progress */}
        {collectionStats.ownedTotal > 0 && (
          <div className="flex items-center gap-3 pt-2 border-t border-surface-100 dark:border-surface-700/60 text-xs">
            <span className="text-surface-500 whitespace-nowrap font-medium">
              Owned Played: <strong className="text-surface-900 dark:text-white">{collectionStats.ownedPlayed}/{collectionStats.ownedTotal}</strong>
            </span>
            <div className="flex-1 h-2 bg-surface-100 dark:bg-surface-900/60 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500"
                style={{ width: `${collectionStats.ownedPlayPct}%` }}
              />
            </div>
            <span className="font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
              {collectionStats.ownedPlayPct}%
            </span>
            {collectionStats.ownedUnplayed > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('Owned');
                  setPlayStateFilter('unplayed');
                }}
                className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap"
              >
                Shelf of Shame ({collectionStats.ownedUnplayed})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Filters & Sort */}
      <div className="flex flex-col xl:flex-row gap-4">
        <div className="flex-1 flex flex-col sm:flex-row gap-3 bg-white dark:bg-surface-800 p-4 rounded-2xl border border-surface-200 dark:border-surface-700 shadow-sm">
          <div className="flex items-center gap-2 text-surface-500 font-medium px-1">
            <Filter size={17} />
          </div>
          <div className="flex-1 flex flex-col gap-3">
            <div className="relative">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-surface-400" />
              <input
                type="text"
                className="input !pl-9 text-sm"
                placeholder="Search title, Korean subtitle, or expansion..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                className="input text-sm"
                value={playerFilter}
                onChange={(e) => setPlayerFilter(e.target.value)}
              >
                <option value="">All Player Counts</option>
                <option value="1">1 Player</option>
                <option value="2">2 Players</option>
                <option value="3">3 Players</option>
                <option value="4">4 Players</option>
                <option value="5">5 Players</option>
                <option value="6">6 Players</option>
                <option value="7+">7+ Players</option>
              </select>
              <select
                className="input text-sm"
                value={weightFilter}
                onChange={(e) => setWeightFilter(e.target.value)}
              >
                <option value="">All Weights</option>
                <option value="1.5">&lt; 1.5</option>
                <option value="2.0">1.5 - 2.0</option>
                <option value="2.5">2.0 - 2.5</option>
                <option value="3.0">2.5 - 3.0</option>
                <option value="3.5">3.0 - 3.5</option>
                <option value="4.0">3.5 - 4.0</option>
                <option value="4.5">4.0 - 4.5</option>
                <option value="5.0">4.5 - 5.0</option>
              </select>
              <select
                className="input text-sm"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                <option value="Owned">Owned</option>
                <option value="Owned by Friends">Owned by Friends</option>
                <option value="Wishlist">Wishlist</option>
                <option value="Preorder">Preorder</option>
                <option value="None">None</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 bg-white dark:bg-surface-800 p-4 rounded-2xl border border-surface-200 dark:border-surface-700 shadow-sm xl:min-w-[290px]">
          <div className="flex items-center gap-2">
            <ArrowUpDown size={16} className="text-surface-500 shrink-0" />
            <select
              className="input w-full text-sm"
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value as SortOption)}
            >
              <option value="most_played">Most Played</option>
              <option value="least_played">Least Played</option>
              <option value="recently_played">Recently Played</option>
              <option value="most_photos">Most Photographs</option>
              <option value="weight_desc">Weight: Heavy → Light</option>
              <option value="weight_asc">Weight: Light → Heavy</option>
              <option value="duration_asc">Duration: Short → Long</option>
              <option value="abc">A to Z</option>
              <option value="zyx">Z to A</option>
              <option value="published">Newest Published</option>
            </select>
          </div>
          <div className="flex items-center justify-between gap-2">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
              >
                <RotateCcw size={13} /> Reset Filters
              </button>
            ) : (
              <span className="text-xs text-surface-400">View Mode</span>
            )}
            <div className="flex bg-surface-100 dark:bg-surface-900/60 p-0.5 rounded-lg border border-surface-200 dark:border-surface-700">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-surface-700 text-primary-600 dark:text-primary-300 shadow-2xs'
                    : 'text-surface-500'
                }`}
                title="Grid View"
              >
                <LayoutGrid size={15} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'list'
                    ? 'bg-white dark:bg-surface-700 text-primary-600 dark:text-primary-300 shadow-2xs'
                    : 'text-surface-500'
                }`}
                title="Compact List View"
              >
                <List size={15} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-between items-center text-sm font-medium text-surface-500 pb-2 border-b border-surface-200 dark:border-surface-700">
        <span>
          Showing <strong className="text-surface-900 dark:text-white">{filteredGames.length}</strong> of {games.length} games
        </span>
      </div>

      {/* Compact List View */}
      {viewMode === 'list' && filteredGames.length > 0 && (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-surface-100 dark:border-surface-700 bg-surface-50/70 dark:bg-surface-800/70 text-[11px] uppercase tracking-wider text-surface-500 font-bold">
                  <th className="px-4 py-3">Game</th>
                  <th className="px-3 py-3 text-center">Players</th>
                  <th className="px-3 py-3 text-center">Duration</th>
                  <th className="px-3 py-3 text-center">Weight</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-center">Plays</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-100 dark:divide-surface-700">
                {filteredGames.map((game) => {
                  const status = game.status || 'Owned';
                  const plays = playCounts[game.id] || 0;
                  return (
                    <tr
                      key={game.id}
                      onClick={() => setViewingHistoryGameId(game.id)}
                      className="hover:bg-surface-50 dark:hover:bg-surface-700/40 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {game.imageUrl && !failedImages[game.imageUrl] ? (
                            <img
                              src={game.imageUrl}
                              alt={game.title}
                              onError={() => markImageFailed(game.imageUrl)}
                              className="w-10 h-10 rounded-lg object-cover shrink-0 border border-surface-200 dark:border-surface-700"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-surface-100 dark:bg-surface-700 flex items-center justify-center shrink-0">
                              <Gamepad2 size={16} className="text-surface-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-surface-900 dark:text-white truncate max-w-[240px]">
                                {game.title}
                              </span>
                              {game.publishedYear && (
                                <span className="text-[10px] text-surface-400">({game.publishedYear})</span>
                              )}
                            </div>
                            {game.subtitle && (
                              <p className="text-xs text-surface-500 truncate max-w-[240px]">{game.subtitle}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center text-xs font-medium">{game.players}</td>
                      <td className="px-3 py-3 text-center text-xs font-medium">{game.duration}m</td>
                      <td className="px-3 py-3 text-center text-xs font-bold">{game.weight}</td>
                      <td className="px-3 py-3">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${STATUS_BADGE_STYLES[status]}`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                            plays > 0
                              ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                              : 'text-surface-400'
                          }`}
                        >
                          {plays}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <a
                          href={getBggUrl(game)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex p-1.5 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-md"
                          title="View on BGG"
                        >
                          <ExternalLink size={15} />
                        </a>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEdit(game);
                          }}
                          className="inline-flex p-1.5 text-surface-500 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/30 rounded-md"
                          title="Edit"
                        >
                          <Edit2 size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(game.id, game.title);
                          }}
                          className="inline-flex p-1.5 text-surface-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-md"
                          title="Delete"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Grid View */}
      {viewMode === 'grid' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredGames.map((game) => {
            const gameImages = getGameImages(game.id, game.imageUrl).filter((u) => !failedImages[u]);
            const status = game.status || 'Owned';

            return (
              <div
                key={game.id}
                onClick={() => setViewingHistoryGameId(game.id)}
                className="card group flex flex-col h-full hover:border-primary-300 dark:hover:border-primary-700 transition-colors cursor-pointer"
              >
                <div className="relative h-48 bg-surface-200 dark:bg-surface-800 overflow-hidden">
                  {gameImages.length > 0 ? (
                    <div
                      id={`carousel-${game.id}`}
                      className="w-full h-full flex overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth"
                    >
                      {gameImages.map((imgUrl, idx) => (
                        <img
                          key={imgUrl}
                          src={imgUrl}
                          alt={`${game.title} - Image ${idx + 1}`}
                          onError={() => markImageFailed(imgUrl)}
                          className="w-full h-full flex-shrink-0 snap-center object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-surface-400">
                      <Gamepad2 size={48} />
                    </div>
                  )}

                  {gameImages.length > 1 && (
                    <div className="absolute bottom-2 left-0 right-0 flex justify-center gap-1.5 z-10">
                      {gameImages.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          aria-label={`Go to image ${idx + 1}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            const container = document.getElementById(`carousel-${game.id}`);
                            if (container) {
                              container.scrollTo({
                                left: container.clientWidth * idx,
                                behavior: 'smooth',
                              });
                            }
                          }}
                          className="w-2 h-2 rounded-full bg-white/50 hover:bg-white backdrop-blur-sm shadow-sm transition-colors cursor-pointer"
                        />
                      ))}
                    </div>
                  )}

                  <div className="absolute top-3 left-3">
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-full backdrop-blur-md shadow-lg ${STATUS_BADGE_STYLES[status]}`}
                    >
                      {status}
                    </span>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setViewingHistoryGameId(game.id);
                    }}
                    className="absolute top-3 right-3 bg-black/60 hover:bg-black/80 backdrop-blur-md text-white text-xs font-bold px-2.5 py-1 rounded-full flex items-center gap-1 shadow-lg transition-colors z-20"
                  >
                    Play Count: {playCounts[game.id] || 0}
                  </button>
                </div>

                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex-1 pr-2 min-w-0">
                      <h3 className="text-xl font-bold text-surface-900 dark:text-white line-clamp-1" title={game.title}>
                        {game.title}
                      </h3>
                      {game.subtitle && (
                        <p className="text-sm font-medium text-surface-500 line-clamp-1" title={game.subtitle}>
                          {game.subtitle}
                        </p>
                      )}
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        {game.publishedYear && (
                          <span className="text-xs font-medium text-surface-500 bg-surface-100 dark:bg-surface-700/50 px-2 py-0.5 rounded-md">
                            {game.publishedYear}
                          </span>
                        )}
                        <a
                          href={getBggUrl(game)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30 inline-flex items-center gap-1 transition-colors"
                          title="View on BoardGameGeek"
                        >
                          <span>BGG</span>
                          <ExternalLink size={11} />
                        </a>
                      </div>
                    </div>
                    <div className="flex opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex-shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEdit(game);
                        }}
                        className="p-1.5 text-surface-500 hover:text-primary-600 rounded-md hover:bg-primary-50 dark:hover:bg-primary-900/30 transition-colors"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(game.id, game.title);
                        }}
                        className="p-1.5 text-surface-500 hover:text-rose-600 rounded-md hover:bg-rose-50 dark:hover:bg-rose-900/30 transition-colors"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-3">
                    <div className="flex flex-col items-center justify-center p-2 rounded-xl bg-surface-50 dark:bg-surface-800/50">
                      <Users size={16} className="text-surface-500 mb-1" />
                      <span className="text-xs font-medium">{game.players}</span>
                    </div>
                    <div className="flex flex-col items-center justify-center p-2 rounded-xl bg-surface-50 dark:bg-surface-800/50">
                      <Clock size={16} className="text-surface-500 mb-1" />
                      <span className="text-xs font-medium">{game.duration}m</span>
                    </div>
                    <div className="flex flex-col items-center justify-center p-2 rounded-xl bg-surface-50 dark:bg-surface-800/50">
                      <BrainCircuit size={16} className="text-surface-500 mb-1" />
                      <span className="text-xs font-medium">{game.weight}</span>
                    </div>
                  </div>
                  {game.expansions && game.expansions.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {game.expansions.map((exp, idx) => (
                        <span
                          key={idx}
                          className="text-[11px] font-medium text-primary-700 dark:text-primary-300 bg-primary-50 dark:bg-primary-900/30 px-2 py-0.5 rounded-md border border-primary-200 dark:border-primary-800"
                        >
                          + {exp.title || `BGG #${exp.bggId}`}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filteredGames.length === 0 && games.length > 0 && (
        <div className="py-16 text-center border-2 border-dashed border-surface-300 dark:border-surface-700 rounded-2xl flex flex-col items-center justify-center text-surface-500 space-y-2">
          <Filter size={44} className="text-surface-300" />
          <p className="text-lg font-medium">No matches found</p>
          <button type="button" onClick={resetFilters} className="btn btn-secondary text-xs mt-1">
            <RotateCcw size={13} /> Reset Filters
          </button>
        </div>
      )}

      {games.length === 0 && (
        <div className="py-16 text-center border-2 border-dashed border-surface-300 dark:border-surface-700 rounded-2xl flex flex-col items-center justify-center text-surface-500">
          <Gamepad2 size={48} className="mb-4 text-surface-300" />
          <p className="text-lg font-medium">No games in your collection</p>
          <p className="text-sm">Click &quot;Add New Game&quot; to get started.</p>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {gameToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-surface-900/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-surface-800 rounded-3xl shadow-xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-6 text-center">
              <Trash2 size={48} className="mx-auto text-red-500 mb-4" />
              <h2 className="text-xl font-bold text-surface-900 dark:text-white mb-2">Delete Game</h2>
              <p className="text-surface-500 dark:text-surface-400 text-sm mb-2">
                Are you sure you want to delete{' '}
                <span className="font-bold text-surface-700 dark:text-surface-200">{gameToDelete.title}</span>?
              </p>
              <p className="text-red-500 dark:text-red-400 text-xs font-medium bg-red-50 dark:bg-red-900/20 p-2 rounded-lg inline-block">
                Warning: This will also delete all related play logs. This action cannot be undone.
              </p>
              <div className="mt-8 flex gap-3">
                <button
                  type="button"
                  onClick={() => setGameToDelete(null)}
                  className="flex-1 px-5 py-2.5 text-sm font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-700 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteGame(gameToDelete.id);
                    setGameToDelete(null);
                  }}
                  className="flex-1 px-5 py-2.5 text-sm font-medium bg-red-600 hover:bg-red-700 text-white rounded-xl transition-colors shadow-sm"
                >
                  Delete Game
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <GameModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} gameToEdit={editingGame} />

      {viewingHistoryGameId && (
        <GameHistoryModal gameId={viewingHistoryGameId} onClose={() => setViewingHistoryGameId(null)} />
      )}
    </div>
  );
}
