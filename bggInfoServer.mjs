import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { gunzipSync } from 'zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(__dirname, 'data');
const dataFilePath = path.join(dataDir, 'db.json');
const legacyDataFilePath = path.resolve(__dirname, 'data.json');
const extraInfoFilePath = path.resolve(__dirname, 'bggExtraInfo.json');

const GEEKDO_GEEKITEMS_URL = 'https://api.geekdo.com/api/geekitems';
const GEEKDO_DYNAMICINFO_URL = 'https://api.geekdo.com/api/dynamicinfo';
const WIKIDATA_SPARQL_URL = 'https://query.wikidata.org/sparql';

const BGG_CACHE = new Map();
const BGG_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const BGG_CACHE_NULL_TTL_MS = 60 * 1000; // 1 minute

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

function resolveDataFilePath() {
  if (fs.existsSync(dataFilePath)) return dataFilePath;
  if (fs.existsSync(legacyDataFilePath)) return legacyDataFilePath;
  return null;
}

async function fetchTextWithTimeout(url, timeoutMs = 8000, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers, redirect: 'follow' });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout(url, timeoutMs = 8000, headers = {}) {
  const text = await fetchTextWithTimeout(url, timeoutMs, {
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
    ...headers,
  });
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function formatPlayers(minRaw, maxRaw) {
  const min = Number(minRaw);
  const max = Number(maxRaw);
  if (!Number.isFinite(min) || min <= 0) return undefined;
  if (!Number.isFinite(max) || max <= 0 || min >= max) return String(min);
  return `${min}-${max}`;
}

function formatDuration(minRaw, maxRaw) {
  const min = Number(minRaw);
  const max = Number(maxRaw);
  const hasMin = Number.isFinite(min) && min > 0;
  const hasMax = Number.isFinite(max) && max > 0;
  if (hasMin && hasMax) {
    return min >= max ? max : `${min}-${max}`;
  }
  if (hasMax) return max;
  if (hasMin) return min;
  return undefined;
}

function pickKoreanSubtitle(alternatenames) {
  if (!Array.isArray(alternatenames)) return undefined;
  const korean = alternatenames
    .map((entry) => (typeof entry === 'string' ? entry : entry?.name || ''))
    .filter((name) => /[\uAC00-\uD7A3]/.test(name));
  return korean[0] || undefined;
}

function normalizeBggUrl(bggId, subtype, canonicalLink) {
  if (canonicalLink && canonicalLink.startsWith('http')) {
    const m = canonicalLink.match(/https?:\/\/boardgamegeek\.com\/(boardgameexpansion|boardgame)\/(\d+)/i);
    if (m) return `https://boardgamegeek.com/${m[1].toLowerCase()}/${m[2]}`;
  }
  const pathType = subtype === 'boardgameexpansion' ? 'boardgameexpansion' : 'boardgame';
  return `https://boardgamegeek.com/${pathType}/${bggId}`;
}

function mapGeekitemToInfo(item, dynamicItem, bggId) {
  if (!item) return null;

  const players = formatPlayers(item.minplayers, item.maxplayers);
  const duration = formatDuration(item.minplaytime, item.maxplaytime);
  const subtitle = pickKoreanSubtitle(item.alternatenames);

  const rawWeight =
    Number(dynamicItem?.stats?.avgweight) ||
    Number(dynamicItem?.polls?.boardgameweight?.averageweight) ||
    Number(item.stats?.avgweight);
  const weight = Number.isFinite(rawWeight) && rawWeight > 0 ? Math.round(rawWeight * 100) / 100 : undefined;

  const year = Number(item.yearpublished);
  const publishedYear = Number.isFinite(year) && year > 0 ? year : undefined;

  const imageUrl =
    item.images?.previewthumb ||
    item.imageurl ||
    item.images?.square200 ||
    item.images?.thumb ||
    undefined;

  return {
    title: item.name || undefined,
    subtitle,
    publishedYear,
    players,
    duration,
    playTime: duration,
    weight,
    imageUrl,
    bggUrl: normalizeBggUrl(bggId, item.subtype, item.canonical_link),
    subtype: item.subtype || undefined,
  };
}

/**
 * Primary live lookup via BGG's public JSON API (api.geekdo.com).
 * Works reliably for both base games and expansions without Cloudflare blocks or API tokens.
 */
async function fetchGeekdoApi(bggId) {
  const [geekRes, dynRes] = await Promise.all([
    fetchJsonWithTimeout(`${GEEKDO_GEEKITEMS_URL}?objectid=${bggId}&objecttype=thing`, 8000),
    fetchJsonWithTimeout(`${GEEKDO_DYNAMICINFO_URL}?objectid=${bggId}&objecttype=thing`, 8000),
  ]);

  const item = geekRes?.item;
  if (!item || !item.name) return null;
  return mapGeekitemToInfo(item, dynRes?.item, bggId);
}

function parseGeekitemPreload(html) {
  if (!html) return null;
  const marker = 'GEEK.geekitemPreload = ';
  const start = html.indexOf(marker);
  if (start === -1) return null;
  let end = html.indexOf('GEEK.geekitemSettings', start);
  if (end === -1) end = html.length;
  const json = html.slice(start + marker.length, end).replace(/;\s*$/, '');
  try {
    const parsed = JSON.parse(json);
    return parsed?.item ?? null;
  } catch {
    return null;
  }
}

async function fetchBggWaybackPreload(bggId) {
  const prefixes = [
    `boardgamegeek.com/boardgame/${bggId}*`,
    `boardgamegeek.com/boardgameexpansion/${bggId}*`,
  ];

  for (const prefix of prefixes) {
    const cdxUrl =
      `https://web.archive.org/cdx/search/cdx?url=${prefix}` +
      '&output=json&filter=statuscode:200&collapse=digest&fl=timestamp,original&limit=10';
    const cdxText = await fetchTextWithTimeout(cdxUrl, 8000);
    if (!cdxText) continue;

    let rows;
    try {
      rows = JSON.parse(cdxText);
    } catch {
      continue;
    }
    if (!Array.isArray(rows) || rows.length < 2) continue;

    const candidates = rows
      .slice(1)
      .filter(
        ([, original]) =>
          original && (original.includes(`/boardgame/${bggId}`) || original.includes(`/boardgameexpansion/${bggId}`))
      )
      .sort((a, b) => (a[0] < b[0] ? -1 : 1));
    if (candidates.length === 0) continue;

    const [timestamp, original] = candidates[candidates.length - 1];
    const raw = await fetchTextWithTimeout(`https://web.archive.org/web/${timestamp}id_/${original}`, 12000);
    if (!raw) continue;

    const html =
      raw.charCodeAt(0) === 0x1f && raw.charCodeAt(1) === 0x8b
        ? gunzipSync(Buffer.from(raw, 'latin1')).toString('utf-8')
        : raw;
    const item = parseGeekitemPreload(html);
    if (item) return mapGeekitemToInfo(item, null, bggId);
  }
  return null;
}

async function fetchWikidata(bggId) {
  const query = `
    SELECT ?item ?title ?koLabel ?year ?image WHERE {
      ?item wdt:P2339 "${bggId}".
      OPTIONAL { ?item rdfs:label ?title. FILTER(LANG(?title) = "en"). }
      OPTIONAL { ?item rdfs:label ?koLabel. FILTER(LANG(?koLabel) = "ko"). }
      OPTIONAL { ?item wdt:P577 ?date. BIND(YEAR(?date) AS ?year). }
      OPTIONAL { ?item wdt:P18 ?image. }
    } LIMIT 1`;

  const url = `${WIKIDATA_SPARQL_URL}?query=${encodeURIComponent(query)}`;
  const json = await fetchJsonWithTimeout(url, 8000, {
    'User-Agent': 'BoardGameLog/1.0 (local auto-fill; no token required)',
  });
  const row = json?.results?.bindings?.[0];
  if (!row) return null;

  return {
    title: row.title?.value || undefined,
    subtitle: row.koLabel?.value || undefined,
    publishedYear: row.year?.value ? Number(row.year.value) : undefined,
    imageUrl: row.image?.value ? row.image.value.replace(/^http:\/\//, 'https://') : undefined,
  };
}

async function fetchLiveBggInfo(bggId) {
  const cached = BGG_CACHE.get(bggId);
  if (cached) {
    const ttlMs = cached.value === null ? BGG_CACHE_NULL_TTL_MS : BGG_CACHE_TTL_MS;
    if (Date.now() - cached.at < ttlMs) return cached.value;
    BGG_CACHE.delete(bggId);
  }

  let value = await fetchGeekdoApi(bggId);
  if (!value) value = await fetchBggWaybackPreload(bggId);
  if (!value) value = await fetchWikidata(bggId);

  BGG_CACHE.set(bggId, { value, at: Date.now() });
  return value;
}

export function findGameInDataFile(bggId) {
  if (!bggId || !/^\d+$/.test(bggId)) return null;
  const targetPath = resolveDataFilePath();
  if (!targetPath) return null;

  try {
    const parsed = JSON.parse(fs.readFileSync(targetPath, 'utf-8'));
    const games = parsed?.state?.games || [];
    const match = games.find(
      (g) =>
        g.id === bggId ||
        (g.bggUrl &&
          (g.bggUrl.includes(`/boardgame/${bggId}`) ||
            g.bggUrl.includes(`/boardgameexpansion/${bggId}`) ||
            g.bggUrl.endsWith(`/${bggId}`)))
    );
    if (!match) return null;

    const duration = match.duration ?? match.playTime;
    return {
      title: match.title,
      subtitle: match.subtitle || '',
      publishedYear: match.publishedYear,
      players: match.players,
      duration,
      playTime: duration,
      weight: match.weight,
      imageUrl: match.imageUrl,
      bggUrl: match.bggUrl,
    };
  } catch (error) {
    console.error('[bgg-info] Error reading db file:', error);
    return null;
  }
}

export function findGameInExtraInfo(bggId) {
  if (!bggId || !/^\d+$/.test(bggId)) return null;
  if (!fs.existsSync(extraInfoFilePath)) return null;

  try {
    const entries = JSON.parse(fs.readFileSync(extraInfoFilePath, 'utf-8'));
    const game = entries[bggId];
    if (!game) return null;

    const duration = game.duration ?? game.playTime ?? '';
    return {
      title: game.title || '',
      subtitle: game.subtitle || '',
      publishedYear: game.publishedYear,
      players: game.players || '',
      duration,
      playTime: duration,
      weight: game.weight,
      imageUrl: game.imageUrl || '',
      bggUrl: game.bggUrl || `https://boardgamegeek.com/boardgame/${bggId}`,
    };
  } catch (error) {
    console.error('[bgg-info] Error reading bggExtraInfo.json:', error);
    return null;
  }
}

function mergeInfo(primary, secondary) {
  if (!primary) return secondary;
  if (!secondary) return primary;
  return {
    title: primary.title || secondary.title,
    subtitle: primary.subtitle || secondary.subtitle,
    publishedYear: primary.publishedYear || secondary.publishedYear,
    players: primary.players || secondary.players,
    duration: primary.duration || secondary.duration,
    playTime: primary.playTime || secondary.playTime,
    weight: primary.weight || secondary.weight,
    imageUrl: primary.imageUrl || secondary.imageUrl,
    bggUrl: primary.bggUrl || secondary.bggUrl,
    subtype: primary.subtype || secondary.subtype,
  };
}

export async function lookupBggServerInfo(bggId, options = {}) {
  if (!bggId || !/^\d+$/.test(bggId)) return null;

  const { liveOnly = false } = options;

  if (!liveOnly) {
    const local = findGameInDataFile(bggId);
    if (local && local.title && local.imageUrl) return local;

    const extra = findGameInExtraInfo(bggId);
    const live = await fetchLiveBggInfo(bggId);
    const merged = mergeInfo(mergeInfo(local, extra), live);
    return merged || null;
  }

  const live = await fetchLiveBggInfo(bggId);
  const extra = findGameInExtraInfo(bggId);
  return mergeInfo(live, extra) || null;
}
