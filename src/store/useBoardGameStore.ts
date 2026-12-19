import { create } from 'zustand';
import { extractBggId } from '../lib/bggUtils';

export const SCHEMA_VERSION = 3;

const generateId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'id-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9);
};

export type GameStatus = 'Owned' | 'Owned by Friends' | 'Wishlist' | 'Preorder' | 'None';

export interface ExpansionRef {
  bggId: string; // BGG ID of the expansion (can be empty for manual-only titles)
  title?: string; // Display title (auto-filled from BGG or entered manually)
}

export interface Game {
  id: string;
  title: string;
  subtitle?: string; // Optional subtitle (e.g., Korean title)
  players: string; // e.g., '2-5'
  duration: number | string; // Duration in minutes (e.g. 60 or '60-90')
  weight: number; // 1.0 - 5.0
  imageUrl: string;
  publishedYear?: number;
  status: GameStatus; // Ownership status
  bggUrl?: string; // BGG page URL
  expansions?: ExpansionRef[]; // Bundled expansions, referenced by BGG ID
}

export interface Player {
  id: string;
  name: string;
  group: 'Family' | 'Friend' | 'Couple' | 'User';
  imageUrl?: string;
}

export interface PlayerScore {
  playerId: string;
  score: number;
}

export interface PlayLog {
  id: string;
  gameId: string;
  date: string; // ISO string
  players: PlayerScore[];
  winnerIds: string[]; // All 1st-place winners (1 for sole winner, >1 for ties)
  reviewMemo: string;
  imageUrls?: string[]; // Uploaded photographs
}

export interface BoardGameStory {
  id: string;
  title: string;
  description: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  coverGradient: string; // Tailwind gradient class
  createdDate: string; // ISO string
}

export interface PersistedBoardGameData {
  games: Game[];
  players: Player[];
  logs: PlayLog[];
  stories: BoardGameStory[];
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';

interface LegacyGame extends Omit<Game, 'duration' | 'status'> {
  duration?: number | string;
  playTime?: number | string;
  totalPlays?: number;
  status?: GameStatus;
}

interface LegacyPlayLog extends PlayLog {
  winnerId?: string | null;
}

/**
 * Pure helper to derive play counts per game from logs (single source of truth).
 */
export function getGamePlayCounts(logs: PlayLog[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const log of logs) {
    counts[log.gameId] = (counts[log.gameId] || 0) + 1;
  }
  return counts;
}

export function getGamePlayCount(logs: PlayLog[], gameId: string): number {
  let count = 0;
  for (const log of logs) {
    if (log.gameId === gameId) count++;
  }
  return count;
}

/**
 * Normalizes and migrates any v0/v1/v2/v3 payload into the canonical v3 schema.
 */
export function normalizePersistedData(
  rawInput: unknown
): { data: PersistedBoardGameData; error?: undefined } | { data?: undefined; error: string } {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return { error: 'Invalid backup file: expected a JSON object.' };
  }

  const root = rawInput as Record<string, unknown>;
  const candidate = (root.state && typeof root.state === 'object' ? root.state : root) as Record<string, unknown>;

  if (!Array.isArray(candidate.games) || !Array.isArray(candidate.players) || !Array.isArray(candidate.logs)) {
    return { error: 'Invalid backup file: missing games, players, or logs arrays.' };
  }

  const rawGames = candidate.games as LegacyGame[];
  const rawPlayers = candidate.players as Player[];
  const rawLogs = candidate.logs as LegacyPlayLog[];
  const rawStories = Array.isArray(candidate.stories) ? (candidate.stories as BoardGameStory[]) : [];

  // Map non-BGG game IDs to their numeric BGG ID when unambiguous
  const usedIds = new Set<string>(rawGames.map((g) => g.id));
  const idMap: Record<string, string> = {};
  for (const g of rawGames) {
    const bggId = extractBggId(g.bggUrl);
    if (bggId && bggId !== g.id && !usedIds.has(bggId)) {
      idMap[g.id] = bggId;
      usedIds.add(bggId);
    }
  }

  const games: Game[] = rawGames.map((g) => {
    const clean = { ...g } as LegacyGame;
    const duration = clean.duration ?? clean.playTime ?? 60;
    delete clean.playTime;
    delete clean.totalPlays;
    return {
      ...clean,
      id: idMap[g.id] || g.id,
      duration,
      status: g.status || 'Owned',
    };
  });

  const logs: PlayLog[] = rawLogs.map((l) => {
    const { winnerId, winnerIds, ...rest } = l;
    return {
      ...rest,
      gameId: idMap[l.gameId] || l.gameId,
      winnerIds: Array.isArray(winnerIds) ? winnerIds : winnerId ? [winnerId] : [],
      reviewMemo: l.reviewMemo ?? '',
    };
  });

  return {
    data: {
      games,
      players: rawPlayers,
      logs,
      stories: rawStories,
    },
  };
}

interface BoardGameState extends PersistedBoardGameData {
  // Runtime-only sync state (never persisted to disk)
  _hasHydrated: boolean;
  _isLoading: boolean;
  _loadError: string | null;
  _saveStatus: SaveStatus;
  _saveError: string | null;
  _revision: number;
  _lastSavedAt: string | null;

  // Sync Actions
  hydrateFromServer: () => Promise<void>;
  retrySave: () => Promise<void>;
  forceSave: () => Promise<void>;
  reloadFromServer: () => Promise<void>;

  // Domain Actions
  addGame: (game: Omit<Game, 'id'>) => void;
  updateGame: (id: string, game: Partial<Game>) => void;
  deleteGame: (id: string) => void;

  addPlayer: (player: Omit<Player, 'id'>) => void;
  updatePlayer: (id: string, player: Partial<Player>) => void;
  deletePlayer: (id: string) => { ok: boolean; reason?: string };

  addLog: (log: Omit<PlayLog, 'id'>) => void;
  updateLog: (id: string, logData: Partial<PlayLog>) => void;
  deleteLog: (id: string) => void;

  addStory: (story: Omit<BoardGameStory, 'id' | 'createdDate'>) => void;
  updateStory: (id: string, story: Partial<BoardGameStory>) => void;
  deleteStory: (id: string) => void;

  importData: (data: PersistedBoardGameData) => void;
}

// Serialized save queue with coalescing so rapid edits never race expectedRevision
let saveInFlight = false;
let pendingSave = false;
let pendingForce = false;

async function flushSaveQueue() {
  if (saveInFlight) return;

  while (pendingSave) {
    const current = useBoardGameStore.getState();
    if (!current._hasHydrated || current._loadError) {
      pendingSave = false;
      pendingForce = false;
      return;
    }

    const force = pendingForce;
    pendingSave = false;
    pendingForce = false;
    saveInFlight = true;

    useBoardGameStore.setState({ _saveStatus: 'saving', _saveError: null });

    try {
      const payload = {
        version: SCHEMA_VERSION,
        expectedRevision: current._revision,
        force,
        state: {
          games: current.games,
          players: current.players,
          logs: current.logs,
          stories: current.stories,
        },
      };

      const res = await fetch('/api/data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.status === 409) {
        const body = await res.json().catch(() => ({}));
        useBoardGameStore.setState({
          _saveStatus: 'conflict',
          _saveError:
            body.message ||
            '다른 탭이나 기기에서 데이터가 변경되었습니다. 최신 데이터를 불러오거나 강제 저장을 선택하세요.',
        });
        pendingSave = false;
        pendingForce = false;
        return;
      }

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }

      const result = await res.json();
      useBoardGameStore.setState({
        _revision: typeof result.revision === 'number' ? result.revision : current._revision + 1,
        _lastSavedAt: result.updatedAt || new Date().toISOString(),
        _saveStatus: 'saved',
        _saveError: null,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      console.error('[Store] Failed to save data:', error);
      useBoardGameStore.setState({
        _saveStatus: 'error',
        _saveError: `저장에 실패했습니다: ${msg}`,
      });
      pendingSave = false;
      pendingForce = false;
      return;
    } finally {
      saveInFlight = false;
    }
  }
}

function scheduleSave(force = false) {
  pendingSave = true;
  if (force) pendingForce = true;
  void flushSaveQueue();
}

export const useBoardGameStore = create<BoardGameState>()((set, get) => ({
  games: [],
  players: [],
  logs: [],
  stories: [],
  _hasHydrated: false,
  _isLoading: true,
  _loadError: null,
  _saveStatus: 'idle',
  _saveError: null,
  _revision: 0,
  _lastSavedAt: null,

  hydrateFromServer: async () => {
    set({ _isLoading: true, _loadError: null });
    try {
      const response = await fetch('/api/data', { cache: 'no-store' });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || `Server responded with HTTP ${response.status}`);
      }

      const payload = await response.json();

      // Fresh install (no db.json yet)
      if (!payload || payload.exists === false || payload.state === null) {
        set({
          games: [],
          players: [],
          logs: [],
          stories: [],
          _revision: 0,
          _lastSavedAt: null,
          _hasHydrated: true,
          _isLoading: false,
          _loadError: null,
          _saveStatus: 'idle',
          _saveError: null,
        });
        return;
      }

      const normalized = normalizePersistedData(payload);
      if (normalized.error || !normalized.data) {
        throw new Error(normalized.error || 'Corrupted database format');
      }

      set({
        games: normalized.data.games,
        players: normalized.data.players,
        logs: normalized.data.logs,
        stories: normalized.data.stories,
        _revision: typeof payload.revision === 'number' ? payload.revision : 0,
        _lastSavedAt: payload.updatedAt || null,
        _hasHydrated: true,
        _isLoading: false,
        _loadError: null,
        _saveStatus: 'idle',
        _saveError: null,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to connect to server';
      console.error('[Store] Failed to load data from server:', error);
      set({
        _hasHydrated: false,
        _isLoading: false,
        _loadError: msg,
      });
    }
  },

  retrySave: async () => {
    scheduleSave(false);
  },

  forceSave: async () => {
    scheduleSave(true);
  },

  reloadFromServer: async () => {
    pendingSave = false;
    pendingForce = false;
    await get().hydrateFromServer();
  },

  addGame: (gameData) => {
    set((state) => {
      const bggId = extractBggId(gameData.bggUrl);
      const idTaken = bggId ? state.games.some((g) => g.id === bggId) : false;
      const newId = bggId && !idTaken ? bggId : generateId();
      return {
        games: [
          ...state.games,
          {
            ...gameData,
            id: newId,
            status: gameData.status || 'Owned',
          },
        ],
      };
    });
    scheduleSave();
  },

  updateGame: (id, gameData) => {
    set((state) => ({
      games: state.games.map((g) => (g.id === id ? { ...g, ...gameData } : g)),
    }));
    scheduleSave();
  },

  deleteGame: (id) => {
    set((state) => ({
      games: state.games.filter((g) => g.id !== id),
      logs: state.logs.filter((l) => l.gameId !== id), // Cascade delete logs
    }));
    scheduleSave();
  },

  addPlayer: (playerData) => {
    set((state) => ({
      players: [...state.players, { ...playerData, id: generateId() }],
    }));
    scheduleSave();
  },

  updatePlayer: (id, playerData) => {
    set((state) => ({
      players: state.players.map((p) => (p.id === id ? { ...p, ...playerData } : p)),
    }));
    scheduleSave();
  },

  deletePlayer: (id) => {
    const state = get();
    const linkedLogCount = state.logs.filter(
      (l) => l.players.some((ps) => ps.playerId === id) || l.winnerIds.includes(id)
    ).length;

    if (linkedLogCount > 0) {
      return {
        ok: false,
        reason: `이 플레이어가 참여한 플레이 기록이 ${linkedLogCount}건 있어 삭제할 수 없습니다.`,
      };
    }

    set((prev) => ({
      players: prev.players.filter((p) => p.id !== id),
    }));
    scheduleSave();
    return { ok: true };
  },

  addLog: (logData) => {
    set((state) => ({
      logs: [...state.logs, { ...logData, id: generateId() }],
    }));
    scheduleSave();
  },

  updateLog: (id, logData) => {
    set((state) => {
      if (!state.logs.some((l) => l.id === id)) return state;
      return {
        logs: state.logs.map((l) => (l.id === id ? { ...l, ...logData } : l)),
      };
    });
    scheduleSave();
  },

  deleteLog: (id) => {
    set((state) => {
      if (!state.logs.some((l) => l.id === id)) return state;
      return {
        logs: state.logs.filter((l) => l.id !== id),
      };
    });
    scheduleSave();
  },

  addStory: (storyData) => {
    set((state) => ({
      stories: [
        ...(state.stories || []),
        { ...storyData, id: generateId(), createdDate: new Date().toISOString() },
      ],
    }));
    scheduleSave();
  },

  updateStory: (id, storyData) => {
    set((state) => ({
      stories: (state.stories || []).map((s) => (s.id === id ? { ...s, ...storyData } : s)),
    }));
    scheduleSave();
  },

  deleteStory: (id) => {
    set((state) => ({
      stories: (state.stories || []).filter((s) => s.id !== id),
    }));
    scheduleSave();
  },

  importData: (data) => {
    set({
      games: data.games || [],
      players: data.players || [],
      logs: data.logs || [],
      stories: data.stories || [],
    });
    scheduleSave();
  },
}));

// Hydrate once on client boot
if (typeof window !== 'undefined') {
  void useBoardGameStore.getState().hydrateFromServer();
}
