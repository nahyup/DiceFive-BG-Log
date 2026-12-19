import type { Game } from '../store/useBoardGameStore';

/**
 * Extracts a numeric BGG ID from a raw ID or URL string.
 * e.g. "342942" -> "342942"
 * e.g. "https://boardgamegeek.com/boardgame/342942/ark-nova" -> "342942"
 */
export function extractBggId(input?: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    return trimmed;
  }

  const match = trimmed.match(/boardgame\/(\d+)/i);
  return match && match[1] ? match[1] : null;
}

/**
 * Formats a raw BGG ID or URL string into a standard direct BGG URL.
 */
export function formatBggUrl(input?: string): string | null {
  const bggId = extractBggId(input);
  if (bggId) {
    return `https://boardgamegeek.com/boardgame/${bggId}`;
  }

  if (input && (input.trim().startsWith('http://') || input.trim().startsWith('https://'))) {
    return input.trim();
  }

  return null;
}

/**
 * Returns the BoardGameGeek (BGG) URL for a game.
 */
export function getBggUrl(game: Pick<Game, 'title'> & { id?: string; bggUrl?: string }): string {
  const formatted = formatBggUrl(game.bggUrl);
  if (formatted) {
    return formatted;
  }

  if (game.id && /^\d+$/.test(game.id)) {
    return `https://boardgamegeek.com/boardgame/${game.id}`;
  }

  const cleanTitle = game.title.replace(/\s*\(\d{4}\)\s*$/, '').trim();
  return `https://boardgamegeek.com/geeksearch.php?action=search&objecttype=boardgame&q=${encodeURIComponent(cleanTitle)}`;
}

export interface BggFetchedInfo {
  title?: string;
  subtitle?: string;
  publishedYear?: number;
  players?: string;
  duration?: number | string;
  weight?: number;
  imageUrl?: string;
  bggUrl: string;
}

/**
 * Looks up detailed game information using BGG ID or URL.
 * Checks local games list first, then the backend /api/bgg-info endpoint.
 */
export async function lookupBggInfo(input: string, gamesList: Game[] = []): Promise<BggFetchedInfo | null> {
  const bggId = extractBggId(input);
  if (!bggId) {
    const formatted = formatBggUrl(input);
    if (formatted) return { bggUrl: formatted };
    return null;
  }

  const targetBggUrl = `https://boardgamegeek.com/boardgame/${bggId}`;

  // 1. Search existing games in collection
  const matchInList = gamesList.find(g => g.id === bggId || extractBggId(g.bggUrl) === bggId);
  if (matchInList) {
    return {
      title: matchInList.title,
      subtitle: matchInList.subtitle,
      publishedYear: matchInList.publishedYear,
      players: matchInList.players,
      duration: matchInList.duration,
      weight: matchInList.weight,
      imageUrl: matchInList.imageUrl,
      bggUrl: targetBggUrl
    };
  }

  // 2. Fetch full details from server (db.json + bggExtraInfo + BGG/Wayback + Wikidata fallback)
  try {
    const res = await fetch(`/api/bgg-info?id=${bggId}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.success && data.game) {
        const dur = data.game.duration ?? data.game.playTime;
        const serverInfo: BggFetchedInfo = {
          title: data.game.title || undefined,
          subtitle: data.game.subtitle || undefined,
          publishedYear: data.game.publishedYear || undefined,
          players: data.game.players || undefined,
          duration: dur || undefined,
          weight: data.game.weight || undefined,
          imageUrl: data.game.imageUrl || undefined,
          bggUrl: targetBggUrl
        };
        if (serverInfo.title || serverInfo.players || serverInfo.duration || serverInfo.imageUrl) {
          return serverInfo;
        }
      }
    }
  } catch (err) {
    console.warn('Failed to fetch from /api/bgg-info:', err);
  }

  // 3. Return formatted direct URL fallback
  return {
    bggUrl: targetBggUrl
  };
}
