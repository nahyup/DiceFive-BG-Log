import type { Player, PlayLog, Game } from '../store/useBoardGameStore';

export interface PlayerStats {
  plays: number;
  wins: number;
  winRate: number;
  elo: number;
  favoriteGameTitle: string;
  favoriteGamePlays: number;
  bestGameTitle: string;
  bestGameWinRate: number;
  xp: number;
  title: string;
  bestWinStreak: number;
  currentWinStreak: number;
}

export type SessionGroup = 'Couple' | 'Family' | 'Friend' | 'Mixed';

export function parseDurationMinutes(duration: number | string | undefined): number {
  if (typeof duration === 'number' && Number.isFinite(duration)) {
    return duration;
  }
  if (typeof duration === 'string') {
    const rangeMatch = duration.match(/(\d+)\s*[-–~]\s*(\d+)/);
    if (rangeMatch) {
      return (Number(rangeMatch[1]) + Number(rangeMatch[2])) / 2;
    }
    const single = parseFloat(duration);
    if (Number.isFinite(single)) return single;
  }
  return 45; // sensible fallback
}

export function getSessionGroup(log: PlayLog, playerMap: Map<string, Player>): SessionGroup {
  const groups = new Set<string>();
  for (const ps of log.players) {
    const group = playerMap.get(ps.playerId)?.group;
    if (group && group !== 'User') {
      groups.add(group);
    }
  }
  if (groups.size === 1) {
    const only = [...groups][0];
    if (only === 'Couple' || only === 'Family' || only === 'Friend') {
      return only;
    }
  }
  return 'Mixed';
}

export function calculateXP(plays: number): number {
  return plays * 10;
}

export function getPlayerTitle(xp: number): string {
  if (xp < 50) return 'Novice';
  if (xp < 200) return 'Regular';
  if (xp < 500) return 'Veteran';
  return 'Game Master';
}

export interface EloHistoryPoint {
  index: number;
  date: string;
  gameTitle: string;
  ratings: Record<string, number>;
}

/**
 * Computes both final ELO scores and chronological ELO trajectory after every multi-player session.
 */
export function calculateEloWithHistory(
  players: Player[],
  logs: PlayLog[],
  games: Game[] = []
): { scores: Record<string, number>; history: EloHistoryPoint[] } {
  const eloScores: Record<string, number> = {};
  const playerPlayCounts: Record<string, number> = {};
  const gameMap = new Map(games.map((g) => [g.id, g]));

  players.forEach((p) => {
    eloScores[p.id] = 1200;
    playerPlayCounts[p.id] = 0;
  });

  const sortedLogs = [...logs].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const history: EloHistoryPoint[] = [];

  if (sortedLogs.length > 0) {
    history.push({
      index: 0,
      date: sortedLogs[0].date,
      gameTitle: 'Start',
      ratings: { ...eloScores },
    });
  }

  sortedLogs.forEach((log, idx) => {
    const logPlayerIds = log.players.map((p) => p.playerId);
    const n = logPlayerIds.length;
    if (n < 2) return;

    const game = gameMap.get(log.gameId);
    const weight = game?.weight || 2.5;

    let baseK = 16; // very light: < 2.0
    if (weight >= 3.5) baseK = 40; // heavy
    else if (weight >= 2.5) baseK = 32; // medium: < 3.5
    else if (weight >= 2.0) baseK = 24; // light: < 2.5

    const changes: Record<string, number> = {};
    logPlayerIds.forEach((id) => {
      changes[id] = 0;
      if (eloScores[id] === undefined) eloScores[id] = 1200;
      playerPlayCounts[id] = (playerPlayCounts[id] || 0) + 1;
    });

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const scoreA = log.players[i].score;
        const scoreB = log.players[j].score;
        const idA = log.players[i].playerId;
        const idB = log.players[j].playerId;

        const ratingA = eloScores[idA];
        const ratingB = eloScores[idB];

        const kA = playerPlayCounts[idA] <= 10 ? baseK * 2 : baseK;
        const kB = playerPlayCounts[idB] <= 10 ? baseK * 2 : baseK;

        const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
        const expectedB = 1 - expectedA;

        let actualA = 0.5;
        if (scoreA > scoreB) actualA = 1;
        else if (scoreA < scoreB) actualA = 0;

        const actualB = 1 - actualA;

        changes[idA] = (changes[idA] || 0) + (kA / (n - 1)) * (actualA - expectedA);
        changes[idB] = (changes[idB] || 0) + (kB / (n - 1)) * (actualB - expectedB);
      }
    }

    logPlayerIds.forEach((id) => {
      eloScores[id] = Math.round(eloScores[id] + (changes[id] || 0)) + 2;
    });

    history.push({
      index: idx + 1,
      date: log.date,
      gameTitle: game?.title || 'Unknown Game',
      ratings: { ...eloScores },
    });
  });

  return { scores: eloScores, history };
}

export function calculateEloScores(players: Player[], logs: PlayLog[], games: Game[] = []): Record<string, number> {
  return calculateEloWithHistory(players, logs, games).scores;
}

export function calculateWinStreaks(playerId: string, logs: PlayLog[]): { best: number; current: number } {
  const playerLogs = logs
    .filter((l) => l.players.some((ps) => ps.playerId === playerId))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  let best = 0;
  let running = 0;

  for (const log of playerLogs) {
    if (log.winnerIds.includes(playerId)) {
      running++;
      if (running > best) best = running;
    } else {
      running = 0;
    }
  }

  return { best, current: running };
}

export function calculatePlayerPerformance(
  player: Player,
  logs: PlayLog[],
  games: Game[],
  elo: number = 1200
): PlayerStats {
  const playerLogs = logs.filter((l) => l.players.some((ps) => ps.playerId === player.id));
  const plays = playerLogs.length;
  const wins = playerLogs.filter((l) => l.winnerIds.includes(player.id)).length;
  const winRate = plays > 0 ? Math.round((wins / plays) * 100) : 0;

  const xp = calculateXP(plays);
  const title = getPlayerTitle(xp);
  const streaks = calculateWinStreaks(player.id, logs);

  const gamePlayCounts: Record<string, number> = {};
  playerLogs.forEach((log) => {
    gamePlayCounts[log.gameId] = (gamePlayCounts[log.gameId] || 0) + 1;
  });
  const favoriteGameId = Object.entries(gamePlayCounts)
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])[0]?.[0];
  const favoriteGame = games.find((g) => g.id === favoriteGameId);
  const favoriteGameTitle = favoriteGame?.title || '';
  const favoriteGamePlays = favoriteGameId ? gamePlayCounts[favoriteGameId] : 0;

  const gameWinCounts: Record<string, number> = {};
  playerLogs.forEach((log) => {
    if (log.winnerIds.includes(player.id)) {
      gameWinCounts[log.gameId] = (gameWinCounts[log.gameId] || 0) + 1;
    }
  });

  let bestGameTitle = '';
  let bestGameWinRate = 0;
  Object.entries(gamePlayCounts).forEach(([gameId, count]) => {
    if (count < 2) return;
    const rate = Math.round(((gameWinCounts[gameId] || 0) / count) * 100);
    if (rate > bestGameWinRate) {
      bestGameWinRate = rate;
      bestGameTitle = games.find((g) => g.id === gameId)?.title || '';
    }
  });

  return {
    plays,
    wins,
    winRate,
    elo,
    favoriteGameTitle,
    favoriteGamePlays,
    bestGameTitle,
    bestGameWinRate,
    xp,
    title,
    bestWinStreak: streaks.best,
    currentWinStreak: streaks.current,
  };
}

export function getPlayerGameHistory(playerId: string, logs: PlayLog[]) {
  return logs
    .filter((l) => l.players.some((ps) => ps.playerId === playerId))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export interface HeadToHeadStat {
  opponentId: string;
  opponentName: string;
  opponentImageUrl?: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  ties: number;
  winRate: number;
}

export function calculateHeadToHeadStats(playerId: string, players: Player[], logs: PlayLog[]): HeadToHeadStat[] {
  const statsMap: Record<string, HeadToHeadStat> = {};

  players.forEach((p) => {
    if (p.id !== playerId) {
      statsMap[p.id] = {
        opponentId: p.id,
        opponentName: p.name,
        opponentImageUrl: p.imageUrl,
        gamesPlayed: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        winRate: 0,
      };
    }
  });

  logs.forEach((log) => {
    const playerLog = log.players.find((p) => p.playerId === playerId);
    if (!playerLog) return;

    log.players.forEach((opponentLog) => {
      if (opponentLog.playerId === playerId) return;

      const opponentId = opponentLog.playerId;
      const stat = statsMap[opponentId];
      if (!stat) return;

      stat.gamesPlayed++;
      if (playerLog.score > opponentLog.score) {
        stat.wins++;
      } else if (playerLog.score < opponentLog.score) {
        stat.losses++;
      } else {
        stat.ties++;
      }
    });
  });

  return Object.values(statsMap)
    .filter((stat) => stat.gamesPlayed > 0)
    .map((stat) => ({
      ...stat,
      winRate: Math.round((stat.wins / stat.gamesPlayed) * 100),
    }))
    .sort((a, b) => b.gamesPlayed - a.gamesPlayed);
}

/**
 * Computes BGG H-Index: largest H such that at least H games have been played >= H times.
 */
export function calculateHIndex(logs: PlayLog[]): { hIndex: number; neededForNext: number } {
  const countsMap: Record<string, number> = {};
  for (const l of logs) {
    countsMap[l.gameId] = (countsMap[l.gameId] || 0) + 1;
  }
  const counts = Object.values(countsMap).sort((a, b) => b - a);
  let h = 0;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] >= i + 1) {
      h = i + 1;
    } else {
      break;
    }
  }
  const nextTarget = h + 1;
  let neededForNext = 0;
  for (let i = 0; i < nextTarget; i++) {
    const current = counts[i] || 0;
    if (current < nextTarget) {
      neededForNext += nextTarget - current;
    }
  }
  return { hIndex: h, neededForNext };
}

export interface MonthlyBucket {
  monthKey: string; // YYYY-MM
  label: string; // e.g., 'Jan', '26.01'
  totalPlays: number;
  totalHours: number;
  byGroup: Record<SessionGroup, number>;
  hoursByGroup: Record<SessionGroup, number>;
  topGameTitle: string;
  topGamePlays: number;
  uniqueGames: number;
}

export function buildMonthlyTrend(logs: PlayLog[], games: Game[], players: Player[]): MonthlyBucket[] {
  if (logs.length === 0) return [];
  const gameMap = new Map(games.map((g) => [g.id, g]));
  const playerMap = new Map(players.map((p) => [p.id, p]));

  const sortedDates = logs.map((l) => l.date.slice(0, 7)).sort();
  const firstYM = sortedDates[0];
  const lastYM = sortedDates[sortedDates.length - 1];

  // Build continuous month range from firstYM to lastYM
  const [startY, startM] = firstYM.split('-').map(Number);
  const [endY, endM] = lastYM.split('-').map(Number);
  const multiYear = startY !== endY;
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const buckets = new Map<
    string,
    {
      bucket: MonthlyBucket;
      gameCounts: Record<string, number>;
    }
  >();

  let y = startY;
  let m = startM;
  while (y < endY || (y === endY && m <= endM)) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const label = multiYear ? `${String(y).slice(2)}.${String(m).padStart(2, '0')}` : monthNames[m - 1];
    buckets.set(key, {
      bucket: {
        monthKey: key,
        label,
        totalPlays: 0,
        totalHours: 0,
        byGroup: { Couple: 0, Family: 0, Friend: 0, Mixed: 0 },
        hoursByGroup: { Couple: 0, Family: 0, Friend: 0, Mixed: 0 },
        topGameTitle: '',
        topGamePlays: 0,
        uniqueGames: 0,
      },
      gameCounts: {},
    });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }

  for (const log of logs) {
    const key = log.date.slice(0, 7);
    const entry = buckets.get(key);
    if (!entry) continue;
    const game = gameMap.get(log.gameId);
    const hours = parseDurationMinutes(game?.duration) / 60;
    const grp = getSessionGroup(log, playerMap);

    entry.bucket.totalPlays += 1;
    entry.bucket.totalHours += hours;
    entry.bucket.byGroup[grp] += 1;
    entry.bucket.hoursByGroup[grp] += hours;
    entry.gameCounts[log.gameId] = (entry.gameCounts[log.gameId] || 0) + 1;
  }

  return [...buckets.values()].map(({ bucket, gameCounts }) => {
    const entries = Object.entries(gameCounts).sort((a, b) => b[1] - a[1]);
    const top = entries[0];
    const topGame = top ? gameMap.get(top[0]) : undefined;
    return {
      ...bucket,
      totalHours: Math.round(bucket.totalHours * 10) / 10,
      uniqueGames: entries.length,
      topGameTitle: topGame?.title || '',
      topGamePlays: top ? top[1] : 0,
    };
  });
}

export interface WeightBucket {
  id: string;
  label: string;
  range: string;
  playedCount: number;
  collectionCount: number;
  color: string;
}

export function buildWeightDistribution(logs: PlayLog[], games: Game[]): WeightBucket[] {
  const tiers: WeightBucket[] = [
    { id: 'light', label: 'Light', range: '< 2.0', playedCount: 0, collectionCount: 0, color: '#10b981' },
    { id: 'med-light', label: 'Med-Light', range: '2.0–2.5', playedCount: 0, collectionCount: 0, color: '#06b6d4' },
    { id: 'medium', label: 'Medium', range: '2.5–3.0', playedCount: 0, collectionCount: 0, color: '#3b82f6' },
    { id: 'med-heavy', label: 'Med-Heavy', range: '3.0–3.5', playedCount: 0, collectionCount: 0, color: '#6366f1' },
    { id: 'heavy', label: 'Heavy', range: '3.5+', playedCount: 0, collectionCount: 0, color: '#f43f5e' },
  ];

  const getIndex = (w: number) => {
    if (w < 2.0) return 0;
    if (w < 2.5) return 1;
    if (w < 3.0) return 2;
    if (w < 3.5) return 3;
    return 4;
  };

  const gameMap = new Map(games.map((g) => [g.id, g]));
  for (const g of games) {
    tiers[getIndex(g.weight || 2.5)].collectionCount += 1;
  }
  for (const l of logs) {
    const g = gameMap.get(l.gameId);
    if (g) tiers[getIndex(g.weight || 2.5)].playedCount += 1;
  }
  return tiers;
}

export interface HallOfFameRecords {
  busiestDay: { date: string; count: number; games: string[] } | null;
  longestStreak: { player: Player; streak: number } | null;
  heaviestPlayed: { game: Game; plays: number } | null;
  biggestTable: { gameTitle: string; date: string; playerCount: number } | null;
  topRivalry: { playerA: Player; playerB: Player; games: number; winsA: number; winsB: number } | null;
  mostPlayedGame: { game: Game; plays: number; hours: number } | null;
}

export function calculateHallOfFame(logs: PlayLog[], games: Game[], players: Player[]): HallOfFameRecords {
  if (logs.length === 0) {
    return {
      busiestDay: null,
      longestStreak: null,
      heaviestPlayed: null,
      biggestTable: null,
      topRivalry: null,
      mostPlayedGame: null,
    };
  }

  const gameMap = new Map(games.map((g) => [g.id, g]));
  const playerMap = new Map(players.map((p) => [p.id, p]));

  // Busiest day
  const byDay = new Map<string, { count: number; games: Set<string> }>();
  for (const l of logs) {
    const day = l.date.slice(0, 10);
    const rec = byDay.get(day) || { count: 0, games: new Set<string>() };
    rec.count += 1;
    const g = gameMap.get(l.gameId);
    if (g) rec.games.add(g.title);
    byDay.set(day, rec);
  }
  const busiestEntry = [...byDay.entries()].sort((a, b) => b[1].count - a[1].count)[0];
  const busiestDay = busiestEntry
    ? { date: busiestEntry[0], count: busiestEntry[1].count, games: [...busiestEntry[1].games] }
    : null;

  // Longest win streak
  let longestStreak: { player: Player; streak: number } | null = null;
  for (const p of players) {
    const { best } = calculateWinStreaks(p.id, logs);
    if (best > 0 && (!longestStreak || best > longestStreak.streak)) {
      longestStreak = { player: p, streak: best };
    }
  }

  // Most played & heaviest played
  const playCounts = new Map<string, number>();
  for (const l of logs) {
    playCounts.set(l.gameId, (playCounts.get(l.gameId) || 0) + 1);
  }

  let heaviestPlayed: { game: Game; plays: number } | null = null;
  let mostPlayedGame: { game: Game; plays: number; hours: number } | null = null;
  for (const [gameId, plays] of playCounts.entries()) {
    const game = gameMap.get(gameId);
    if (!game) continue;
    if (!heaviestPlayed || game.weight > heaviestPlayed.game.weight) {
      heaviestPlayed = { game, plays };
    }
    if (!mostPlayedGame || plays > mostPlayedGame.plays) {
      mostPlayedGame = {
        game,
        plays,
        hours: Math.round((plays * parseDurationMinutes(game.duration)) / 6) / 10,
      };
    }
  }

  // Biggest table
  const biggestLog = [...logs].sort((a, b) => b.players.length - a.players.length)[0];
  const biggestTable = biggestLog
    ? {
        gameTitle: gameMap.get(biggestLog.gameId)?.title || 'Unknown Game',
        date: biggestLog.date.slice(0, 10),
        playerCount: biggestLog.players.length,
      }
    : null;

  // Top rivalry (most games played together between 2 players)
  const pairStats = new Map<string, { idA: string; idB: string; games: number; winsA: number; winsB: number }>();
  for (const l of logs) {
    const ps = l.players;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const [a, b] = ps[i].playerId < ps[j].playerId ? [ps[i], ps[j]] : [ps[j], ps[i]];
        const key = `${a.playerId}|${b.playerId}`;
        const rec = pairStats.get(key) || { idA: a.playerId, idB: b.playerId, games: 0, winsA: 0, winsB: 0 };
        rec.games += 1;
        if (a.score > b.score) rec.winsA += 1;
        else if (b.score > a.score) rec.winsB += 1;
        pairStats.set(key, rec);
      }
    }
  }
  const topPair = [...pairStats.values()].sort((a, b) => b.games - a.games)[0];
  let topRivalry: HallOfFameRecords['topRivalry'] = null;
  if (topPair) {
    const playerA = playerMap.get(topPair.idA);
    const playerB = playerMap.get(topPair.idB);
    if (playerA && playerB) {
      topRivalry = { playerA, playerB, games: topPair.games, winsA: topPair.winsA, winsB: topPair.winsB };
    }
  }

  return { busiestDay, longestStreak, heaviestPlayed, biggestTable, topRivalry, mostPlayedGame };
}
