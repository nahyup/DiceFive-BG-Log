import type { Game } from '../store/useBoardGameStore';

/**
 * Extracts a numeric BGG ID from a raw ID or BGG URL string (supports boardgame, boardgameexpansion, etc.).
 * e.g. "342942" -> "342942"
 * e.g. "https://boardgamegeek.com/boardgame/342942/ark-nova" -> "342942"
 * e.g. "https://boardgamegeek.com/boardgameexpansion/368966/ark-nova-marine-worlds" -> "368966"
 */
export function extractBggId(input?: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    return trimmed;
  }

  const match = trimmed.match(/boardgame(?:expansion|accessory|compilation|implementation)?\/(\d+)/i);
  if (match && match[1]) return match[1];

  const genericBgg = trimmed.match(/boardgamegeek\.com\/[^/]+\/(\d+)/i);
  return genericBgg && genericBgg[1] ? genericBgg[1] : null;
}

/**
 * Formats a raw BGG ID or URL string into a standard direct BGG URL.
 */
export function formatBggUrl(input?: string): string | null {
  const bggId = extractBggId(input);
  if (bggId) {
    const isExpansion = Boolean(input && /boardgameexpansion\//i.test(input));
    const pathType = isExpansion ? 'boardgameexpansion' : 'boardgame';
    return `https://boardgamegeek.com/${pathType}/${bggId}`;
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
  subtype?: string;
}

/**
 * Looks up detailed game or expansion information using BGG ID or URL.
 * Always queries /api/bgg-info (backed by api.geekdo.com + fallbacks) when liveOnly is true,
 * so refreshing an existing game fetches fresh BGG metadata & cover art.
 */
export async function lookupBggInfo(
  input: string,
  gamesList: Game[] = [],
  options: { liveOnly?: boolean } = {}
): Promise<BggFetchedInfo | null> {
  const bggId = extractBggId(input);
  if (!bggId) {
    const formatted = formatBggUrl(input);
    if (formatted) return { bggUrl: formatted };
    return null;
  }

  const targetBggUrl = formatBggUrl(input) || `https://boardgamegeek.com/boardgame/${bggId}`;

  // 1. Check existing games in collection unless live refresh is requested
  if (!options.liveOnly) {
    const matchInList = gamesList.find((g) => g.id === bggId || extractBggId(g.bggUrl) === bggId);
    if (matchInList && matchInList.title && matchInList.imageUrl) {
      return {
        title: matchInList.title,
        subtitle: matchInList.subtitle,
        publishedYear: matchInList.publishedYear,
        players: matchInList.players,
        duration: matchInList.duration,
        weight: matchInList.weight,
        imageUrl: matchInList.imageUrl,
        bggUrl: targetBggUrl,
      };
    }
  }

  // 2. Fetch full details from server (api.geekdo.com + extra info + Wayback/Wikidata fallback)
  try {
    const liveParam = options.liveOnly ? '&live=1' : '';
    const res = await fetch(`/api/bgg-info?id=${bggId}${liveParam}`);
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
          bggUrl: data.game.bggUrl || targetBggUrl,
          subtype: data.game.subtype || undefined,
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
    bggUrl: targetBggUrl,
  };
}
