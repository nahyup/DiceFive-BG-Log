import { useState, useRef, useMemo } from 'react';
import { useBoardGameStore, type Player } from '../store/useBoardGameStore';
import {
  Users,
  UserPlus,
  Trash2,
  Shield,
  User,
  Heart,
  Pencil,
  Upload,
  Search,
  ArrowUpDown,
  Flame,
  Gamepad2,
  TrendingUp,
  TrendingDown,
  Award,
} from 'lucide-react';
import { PlayerDetailsModal } from '../components/PlayerDetailsModal';
import { calculatePlayerPerformance, calculateEloScores } from '../lib/statsUtils';
import { compressImage } from '../lib/imageUtils';

type PlayerGroupFilter = 'All' | 'Family' | 'Couple' | 'Friend';
type PlayerSort = 'elo' | 'plays' | 'winRate' | 'name';

const GroupBadge = ({ group }: { group: 'Family' | 'Friend' | 'Couple' | 'User' }) => {
  switch (group) {
    case 'Family':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400">
          <Users size={11} /> Family
        </span>
      );
    case 'Couple':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-400">
          <Heart size={11} /> Couple
        </span>
      );
    case 'User':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary-100 text-primary-800 dark:bg-primary-900/30 dark:text-primary-400">
          <Shield size={11} /> User
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400">
          <User size={11} /> Friend
        </span>
      );
  }
};

export default function PlayerManagement() {
  const store = useBoardGameStore();
  const eloScores = useMemo(
    () => calculateEloScores(store.players, store.logs, store.games),
    [store.players, store.logs, store.games]
  );

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [playerToDelete, setPlayerToDelete] = useState<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);

  // Filter & Sort state
  const [groupFilter, setGroupFilter] = useState<PlayerGroupFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<PlayerSort>('elo');

  // Form state
  const [name, setName] = useState('');
  const [group, setGroup] = useState<'Family' | 'Friend' | 'Couple' | 'User'>('Friend');
  const [imageUrl, setImageUrl] = useState('');
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const enrichedPlayers = useMemo(() => {
    return store.players.map((p) => ({
      player: p,
      stats: calculatePlayerPerformance(p, store.logs, store.games, eloScores[p.id]),
    }));
  }, [store.players, store.logs, store.games, eloScores]);

  const groupCounts = useMemo(() => {
    const counts = { All: store.players.length, Family: 0, Couple: 0, Friend: 0 };
    for (const p of store.players) {
      if (p.group === 'Family') counts.Family++;
      else if (p.group === 'Couple') counts.Couple++;
      else if (p.group === 'Friend') counts.Friend++;
    }
    return counts;
  }, [store.players]);

  const displayedPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedPlayers
      .filter(({ player }) => {
        if (groupFilter !== 'All' && player.group !== groupFilter) return false;
        if (q && !player.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'elo':
            return b.stats.elo - a.stats.elo;
          case 'plays':
            return b.stats.plays - a.stats.plays;
          case 'winRate':
            return b.stats.winRate - a.stats.winRate;
          case 'name':
            return a.player.name.localeCompare(b.player.name);
        }
      });
  }, [enrichedPlayers, groupFilter, searchQuery, sortBy]);

  const resetForm = () => {
    setName('');
    setGroup('Friend');
    setImageUrl('');
    setPreviewImage(null);
    setEditingPlayerId(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleOpenAddModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (player: Player) => {
    resetForm();
    setEditingPlayerId(player.id);
    setName(player.name);
    setGroup(player.group);
    setImageUrl(player.imageUrl || '');
    setPreviewImage(player.imageUrl || null);
    setIsModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setPreviewImage(
        'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSJjdXJyZW50Q29sb3IiIHN0cm9rZS13aWR0aD0iMiIgY2xhc3M9ImFuaW1hdGUtc3BpbiI+PGNpcmNsZSBjeD0iMTIiIGN5PSIxMiIgcj0iMTAiIHN0cm9rZS1vcGFjaXR5PSIwLjI1IiAvPjxwYXRoIGQ9Ik0xMiA0YS41LjUgMCAwIDEtLjVhLjUuNSAwIDAgMS0xIDAgMTAgMTAgMCAwIDEgMCAyMCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiAvPjwvc3ZnPg=='
      );

      const compressedBase64 = await compressImage(file, 200, 200, 0.8);

      const response = await fetch('/api/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          image: compressedBase64,
          name: file.name,
        }),
      });

      if (!response.ok) {
        throw new Error(`Upload failed: ${response.statusText}`);
      }

      const { url } = await response.json();
      setPreviewImage(url);
    } catch (error) {
      console.error('Failed to upload image:', error);
      alert('Failed to process image. It might be corrupted or too large.');
      setPreviewImage(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const finalImageUrl =
      previewImage || imageUrl.trim() || `https://api.dicebear.com/7.x/avataaars/svg?seed=${name}`;

    if (editingPlayerId) {
      store.updatePlayer(editingPlayerId, { name: name.trim(), group, imageUrl: finalImageUrl });
    } else {
      store.addPlayer({ name: name.trim(), group, imageUrl: finalImageUrl });
    }

    setIsModalOpen(false);
    resetForm();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-surface-900 dark:text-white">Player Management</h1>
          <p className="text-surface-500 dark:text-surface-400 text-sm mt-0.5">
            {store.players.length} players tracked · Click any card for detailed ELO, head-to-head, and match history
          </p>
        </div>
        <button
          onClick={handleOpenAddModal}
          className="btn btn-primary self-start sm:self-auto"
        >
          <UserPlus size={18} />
          <span>Add Player</span>
        </button>
      </div>

      {/* Group Tabs + Search + Sort Bar */}
      <div className="card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['All', 'Family', 'Couple', 'Friend'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroupFilter(g)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                groupFilter === g
                  ? 'bg-primary-600 text-white shadow-xs'
                  : 'bg-surface-100 dark:bg-surface-700/60 text-surface-600 dark:text-surface-300 hover:bg-surface-200 dark:hover:bg-surface-700'
              }`}
            >
              {g} <span className="opacity-75 ml-0.5">({groupCounts[g]})</span>
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400" />
            <input
              type="text"
              placeholder="Search player..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input !pl-8 !py-1.5 text-sm sm:w-44"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <ArrowUpDown size={14} className="text-surface-400 shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as PlayerSort)}
              className="input !py-1.5 text-sm"
            >
              <option value="elo">Sort: ELO Rating</option>
              <option value="plays">Sort: Most Plays</option>
              <option value="winRate">Sort: Win Rate</option>
              <option value="name">Sort: Name</option>
            </select>
          </div>
        </div>
      </div>

      {/* Player Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {displayedPlayers.map(({ player, stats }) => {
          const eloDelta = stats.elo - 1200;
          return (
            <div
              key={player.id}
              onClick={() => setSelectedPlayerId(player.id)}
              className="bg-white dark:bg-surface-800 rounded-2xl p-5 border border-surface-200 dark:border-surface-700 shadow-sm flex flex-col items-center text-center group cursor-pointer hover:border-primary-500 dark:hover:border-primary-500 transition-all hover:shadow-md relative"
            >
              {/* ELO Top-Right Pill */}
              <div className="absolute top-3 right-3 flex flex-col items-end">
                <span className="text-xs font-display font-bold px-2 py-0.5 rounded-lg bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 border border-primary-100 dark:border-primary-800/60">
                  {stats.elo}
                </span>
                {stats.plays > 0 && eloDelta !== 0 && (
                  <span
                    className={`inline-flex items-center text-[10px] font-bold mt-0.5 ${
                      eloDelta > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                    }`}
                  >
                    {eloDelta > 0 ? <TrendingUp size={10} className="mr-0.5" /> : <TrendingDown size={10} className="mr-0.5" />}
                    {eloDelta > 0 ? `+${eloDelta}` : eloDelta}
                  </span>
                )}
              </div>

              {/* Streak Top-Left Pill */}
              {stats.bestWinStreak >= 2 && (
                <div
                  className="absolute top-3 left-3 inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-50 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 border border-orange-200/70 dark:border-orange-800/50"
                  title={`Best streak: ${stats.bestWinStreak}W${stats.currentWinStreak > 0 ? ` (Current: ${stats.currentWinStreak}W)` : ''}`}
                >
                  <Flame size={10} /> {stats.bestWinStreak}W
                </div>
              )}

              <div className="relative mb-3 mt-1">
                {player.imageUrl ? (
                  <img
                    src={player.imageUrl}
                    alt={player.name}
                    className="w-20 h-20 rounded-full object-cover border-4 border-surface-100 dark:border-surface-700 shadow-sm bg-surface-100 dark:bg-surface-700"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-surface-200 dark:bg-surface-700 flex items-center justify-center border-4 border-surface-100 dark:border-surface-700 shadow-sm">
                    <User size={34} className="text-surface-400" />
                  </div>
                )}
              </div>

              <h3 className="text-lg font-bold text-surface-900 dark:text-white mb-1">{player.name}</h3>
              <div className="flex items-center gap-1.5 flex-wrap justify-center">
                <GroupBadge group={player.group} />
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-100 dark:bg-surface-700/70 text-surface-600 dark:text-surface-300">
                  <Award size={10} className="text-primary-500" /> {stats.title}
                </span>
              </div>

              {/* Win Rate Progress Bar */}
              <div className="w-full mt-4 space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-surface-500 font-medium">
                    {stats.wins}W / {stats.plays}P
                  </span>
                  <span className="font-display font-bold text-primary-600 dark:text-primary-400 text-sm">
                    {stats.winRate}%
                  </span>
                </div>
                <div className="w-full h-2 bg-surface-100 dark:bg-surface-900/60 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-primary-500 to-indigo-500 rounded-full transition-all duration-500"
                    style={{ width: `${stats.winRate}%` }}
                  />
                </div>
              </div>

              {/* Favorite Game */}
              <div className="w-full mt-3 min-h-[22px] flex items-center justify-center gap-1 text-[11px] text-surface-500">
                {stats.favoriteGameTitle ? (
                  <>
                    <Gamepad2 size={12} className="text-surface-400 shrink-0" />
                    <span className="truncate max-w-[160px]" title={`Favorite: ${stats.favoriteGameTitle}`}>
                      {stats.favoriteGameTitle}
                    </span>
                  </>
                ) : (
                  <span className="text-surface-400 italic">No favorite yet</span>
                )}
              </div>

              {/* Actions */}
              <div className="mt-3 pt-3 border-t border-surface-100 dark:border-surface-700 w-full flex justify-between items-center">
                <span className="text-[10px] font-semibold text-surface-400">{stats.xp} XP</span>
                <div className="flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenEditModal(player);
                    }}
                    className="p-1.5 text-surface-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-lg transition-colors"
                    title="Edit player"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setPlayerToDelete(player.id);
                    }}
                    disabled={player.group === 'User'}
                    className="p-1.5 text-surface-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title={player.group === 'User' ? 'Cannot delete the main user' : 'Delete player'}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {displayedPlayers.length === 0 && (
          <div className="col-span-full bg-white dark:bg-surface-800 rounded-2xl p-8 border border-surface-200 dark:border-surface-700 text-center">
            <Users size={48} className="mx-auto text-surface-300 dark:text-surface-600 mb-4" />
            <h3 className="text-lg font-medium text-surface-900 dark:text-white mb-2">
              {store.players.length === 0 ? 'No players yet' : 'No matching players'}
            </h3>
            <p className="text-surface-500 dark:text-surface-400 max-w-sm mx-auto text-sm">
              {store.players.length === 0
                ? 'Add players to start tracking who you play games with and keep track of scores.'
                : 'Try adjusting the group filter or search query.'}
            </p>
          </div>
        )}
      </div>

      {/* Add/Edit Player Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-surface-900/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-surface-800 rounded-3xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-surface-200 dark:border-surface-700 flex items-center justify-between bg-surface-50/50 dark:bg-surface-800/50">
              <h2 className="text-lg font-bold text-surface-900 dark:text-white">
                {editingPlayerId ? 'Edit Player' : 'Add New Player'}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-2 text-surface-500 hover:text-surface-900 dark:hover:text-white hover:bg-surface-200 dark:hover:bg-surface-700 rounded-lg transition-colors"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
                    Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-4 py-2.5 bg-white dark:bg-surface-900 border border-surface-300 dark:border-surface-600 rounded-xl focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all dark:text-white"
                    placeholder="Enter player name"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
                    Group
                  </label>
                  <select
                    value={group}
                    onChange={(e) => setGroup(e.target.value as 'Family' | 'Friend' | 'Couple' | 'User')}
                    className="w-full px-4 py-2.5 bg-white dark:bg-surface-900 border border-surface-300 dark:border-surface-600 rounded-xl focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all dark:text-white"
                  >
                    <option value="Friend">Friend</option>
                    <option value="Family">Family</option>
                    <option value="Couple">Couple</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
                    Profile Image
                  </label>
                  <div className="flex items-center gap-4">
                    <div className="shrink-0 relative group">
                      {previewImage || imageUrl ? (
                        <img
                          src={previewImage || imageUrl}
                          alt="Preview"
                          className="w-16 h-16 rounded-full object-cover border-2 border-surface-200 dark:border-surface-700 bg-surface-100 dark:bg-surface-800"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-full bg-surface-100 dark:bg-surface-800 border-2 border-surface-200 dark:border-surface-700 flex items-center justify-center">
                          <User size={24} className="text-surface-400" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 space-y-2">
                      <input
                        type="url"
                        value={imageUrl}
                        onChange={(e) => {
                          setImageUrl(e.target.value);
                          setPreviewImage(null);
                        }}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-surface-900 border border-surface-300 dark:border-surface-600 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none transition-all dark:text-white"
                        placeholder="Or enter image URL"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="file"
                          ref={fileInputRef}
                          onChange={handleImageUpload}
                          accept="image/*"
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-surface-700 dark:text-surface-300 bg-surface-100 hover:bg-surface-200 dark:bg-surface-700 dark:hover:bg-surface-600 rounded-lg transition-colors border border-surface-200 dark:border-surface-600"
                        >
                          <Upload size={14} />
                          Upload Image
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex gap-3 justify-end">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2.5 text-sm font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-700 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-xl transition-colors shadow-sm"
                >
                  {editingPlayerId ? 'Save Changes' : 'Add Player'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {playerToDelete &&
        (() => {
          const linkedLogCount = store.logs.filter(
            (l) => l.players.some((ps) => ps.playerId === playerToDelete) || l.winnerIds.includes(playerToDelete)
          ).length;
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-surface-900/50 backdrop-blur-sm">
              <div className="bg-white dark:bg-surface-800 rounded-3xl shadow-xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                <div className="px-6 py-6 text-center">
                  <Trash2 size={48} className="mx-auto text-red-500 mb-4" />
                  <h2 className="text-xl font-bold text-surface-900 dark:text-white mb-2">Delete Player</h2>
                  {linkedLogCount > 0 ? (
                    <p className="text-amber-600 dark:text-amber-400 text-sm bg-amber-50 dark:bg-amber-900/20 p-3 rounded-xl border border-amber-200 dark:border-amber-800">
                      이 플레이어가 참여한 플레이 기록이 <strong>{linkedLogCount}건</strong> 있어 삭제할 수 없습니다. 기록 정합성을 유지하려면 먼저 해당 로그를 수정하거나 삭제하세요.
                    </p>
                  ) : (
                    <p className="text-surface-500 dark:text-surface-400 text-sm">
                      Are you sure you want to delete this player? This action cannot be undone.
                    </p>
                  )}
                  <div className="mt-8 flex gap-3">
                    <button
                      type="button"
                      onClick={() => setPlayerToDelete(null)}
                      className="flex-1 px-5 py-2.5 text-sm font-medium text-surface-700 dark:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-700 rounded-xl transition-colors"
                    >
                      {linkedLogCount > 0 ? 'Close' : 'Cancel'}
                    </button>
                    {linkedLogCount === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const result = store.deletePlayer(playerToDelete);
                          if (!result.ok && result.reason) {
                            alert(result.reason);
                          }
                          setPlayerToDelete(null);
                        }}
                        className="flex-1 px-5 py-2.5 text-sm font-medium bg-red-600 hover:bg-red-700 text-white rounded-xl transition-colors shadow-sm"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Player Details Modal */}
      {selectedPlayerId && (
        <PlayerDetailsModal playerId={selectedPlayerId} onClose={() => setSelectedPlayerId(null)} />
      )}
    </div>
  );
}
