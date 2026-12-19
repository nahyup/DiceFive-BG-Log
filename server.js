import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import cors from 'cors';
import { lookupBggServerInfo } from './bggInfoServer.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT || 3000);

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(__dirname, 'data');
const dataFilePath = path.join(DATA_DIR, 'db.json');
const uploadsDir = path.join(DATA_DIR, 'uploads');
const backupsDir = path.join(DATA_DIR, 'backups');

const SCHEMA_VERSION = 3;
const MAX_BACKUPS = Number(process.env.MAX_BACKUPS || 30);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB decoded image limit

const ALLOWED_IMAGE_MIMES = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

// Ensure data directories exist and migrate legacy root data.json if present
function ensureStorageDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });

  const legacyDataPath = path.resolve(__dirname, 'data.json');
  if (!fs.existsSync(dataFilePath) && fs.existsSync(legacyDataPath)) {
    fs.copyFileSync(legacyDataPath, dataFilePath);
    console.log(`[Storage] Migrated legacy data.json -> ${dataFilePath}`);
  }
}

ensureStorageDirs();

// In-process write serialization queue to prevent overlapping writes
let writeChain = Promise.resolve();
function withWriteLock(task) {
  const next = writeChain.then(task, task);
  writeChain = next.catch(() => {});
  return next;
}

function writeFileAtomic(targetPath, content) {
  const dir = path.dirname(targetPath);
  const tmpPath = path.join(dir, `.${path.basename(targetPath)}.${process.pid}.${Date.now()}.tmp`);
  try {
    const fd = fs.openSync(tmpPath, 'w', 0o644);
    try {
      if (Buffer.isBuffer(content)) {
        fs.writeSync(fd, content);
      } else {
        fs.writeSync(fd, content, 0, 'utf-8');
      }
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

function readDbFile() {
  if (!fs.existsSync(dataFilePath)) {
    return null;
  }
  const raw = fs.readFileSync(dataFilePath, 'utf-8');
  const parsed = JSON.parse(raw);
  return {
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    revision: typeof parsed.revision === 'number' ? parsed.revision : 0,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    state: parsed.state ?? null,
  };
}

function formatBackupTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-` +
    `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
  );
}

function createRollingBackup(currentRevision) {
  if (!fs.existsSync(dataFilePath)) return;
  fs.mkdirSync(backupsDir, { recursive: true });
  const backupName = `db-${formatBackupTimestamp()}-rev${currentRevision}.json`;
  const backupPath = path.join(backupsDir, backupName);
  fs.copyFileSync(dataFilePath, backupPath);

  // Prune oldest auto-backups (keep pre-migration snapshots intact)
  const autoBackups = fs
    .readdirSync(backupsDir)
    .filter((name) => /^db-\d{8}-\d{6}-rev\d+\.json$/.test(name))
    .sort();
  while (autoBackups.length > MAX_BACKUPS) {
    const oldest = autoBackups.shift();
    if (oldest) {
      try {
        fs.unlinkSync(path.join(backupsDir, oldest));
      } catch (err) {
        console.warn('[Storage] Failed to prune old backup:', oldest, err.message);
      }
    }
  }
}

function validateAndSanitizeState(rawState) {
  if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) {
    return { error: 'state must be an object' };
  }

  const { games, players, logs, stories = [] } = rawState;

  if (!Array.isArray(games)) return { error: 'state.games must be an array' };
  if (!Array.isArray(players)) return { error: 'state.players must be an array' };
  if (!Array.isArray(logs)) return { error: 'state.logs must be an array' };
  if (!Array.isArray(stories)) return { error: 'state.stories must be an array' };

  const cleanGames = [];
  for (let i = 0; i < games.length; i++) {
    const g = games[i];
    if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !g.id.trim() || typeof g.title !== 'string') {
      return { error: `Invalid game at index ${i}` };
    }
    const { playTime, totalPlays: _ignoredPlays, ...rest } = g;
    cleanGames.push({
      ...rest,
      duration: g.duration ?? playTime ?? 60,
      status: g.status || 'Owned',
    });
  }

  const cleanPlayers = [];
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id.trim() || typeof p.name !== 'string') {
      return { error: `Invalid player at index ${i}` };
    }
    cleanPlayers.push(p);
  }

  const cleanLogs = [];
  for (let i = 0; i < logs.length; i++) {
    const l = logs[i];
    if (
      !l ||
      typeof l !== 'object' ||
      typeof l.id !== 'string' ||
      typeof l.gameId !== 'string' ||
      typeof l.date !== 'string' ||
      !Array.isArray(l.players) ||
      !Array.isArray(l.winnerIds)
    ) {
      return { error: `Invalid play log at index ${i}` };
    }
    cleanLogs.push(l);
  }

  const cleanStories = [];
  for (let i = 0; i < stories.length; i++) {
    const st = stories[i];
    if (!st || typeof st !== 'object' || typeof st.id !== 'string' || typeof st.title !== 'string') {
      return { error: `Invalid story at index ${i}` };
    }
    cleanStories.push(st);
  }

  return {
    state: {
      games: cleanGames,
      players: cleanPlayers,
      logs: cleanLogs,
      stories: cleanStories,
    },
  };
}

function detectImageMagic(buf) {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  // GIF: GIF87a or GIF89a
  if (buf.subarray(0, 6).toString('ascii') === 'GIF87a' || buf.subarray(0, 6).toString('ascii') === 'GIF89a') {
    return 'gif';
  }
  // WEBP: RIFF....WEBP
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'webp';
  }
  return null;
}

function collectReferencedUploads(db) {
  const referenced = new Set();
  const state = db?.state;
  const recordUrl = (url) => {
    if (typeof url === 'string' && url.startsWith('/uploads/')) {
      referenced.add(path.basename(url.slice('/uploads/'.length)));
    }
  };

  if (state) {
    for (const g of state.games || []) recordUrl(g.imageUrl);
    for (const p of state.players || []) recordUrl(p.imageUrl);
    for (const l of state.logs || []) {
      for (const u of l.imageUrls || []) recordUrl(u);
    }
  }

  // Also preserve images referenced by static HTML retrospective/chronicle files in repo root/public
  const htmlCandidates = [
    path.resolve(__dirname, '2026-annual-retrospective.html'),
    path.resolve(__dirname, '2026-youtube-slide-deck.html'),
    path.resolve(__dirname, 'dice-five-2026-chronicle.html'),
    path.resolve(__dirname, 'public/dice-five-2026-chronicle.html'),
  ];
  for (const htmlFile of htmlCandidates) {
    if (!fs.existsSync(htmlFile)) continue;
    try {
      const content = fs.readFileSync(htmlFile, 'utf-8');
      const matches = content.matchAll(/(?:\/|^|["'])uploads\/([^"'?#\s<>]+)/g);
      for (const m of matches) {
        if (m[1]) referenced.add(path.basename(m[1]));
      }
    } catch {
      // ignore read errors on optional html files
    }
  }

  return referenced;
}

function findOrphanUploads() {
  const db = readDbFile();
  const referenced = collectReferencedUploads(db);
  if (!fs.existsSync(uploadsDir)) return { orphans: [], totalBytes: 0 };

  const files = fs.readdirSync(uploadsDir);
  const orphans = [];
  let totalBytes = 0;

  for (const fileName of files) {
    if (fileName.startsWith('.')) continue;
    const fullPath = path.join(uploadsDir, fileName);
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) continue;
    if (!referenced.has(fileName)) {
      orphans.push({ fileName, size: stat.size, mtime: stat.mtime.toISOString() });
      totalBytes += stat.size;
    }
  }
  return { orphans, totalBytes };
}

// Middleware
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use('/uploads', express.static(uploadsDir, { maxAge: '7d' }));

const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
}

// API: Get Data
app.get('/api/data', (_req, res) => {
  try {
    const db = readDbFile();
    if (!db) {
      return res.json({
        exists: false,
        version: SCHEMA_VERSION,
        revision: 0,
        updatedAt: null,
        state: null,
      });
    }
    return res.json({
      exists: true,
      version: db.version,
      revision: db.revision,
      updatedAt: db.updatedAt,
      state: db.state,
    });
  } catch (error) {
    console.error('[API] Error reading db.json:', error);
    return res.status(500).json({ error: 'Failed to read database file' });
  }
});

// API: Write Data (with validation, optimistic concurrency, rolling backup, atomic write)
app.post('/api/data', async (req, res) => {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'Invalid request body' });
    }

    const { state: rawState, version, expectedRevision, force = false } = body;
    const validation = validateAndSanitizeState(rawState);
    if (validation.error) {
      return res.status(400).json({ error: validation.error });
    }

    const result = await withWriteLock(async () => {
      const existing = readDbFile();
      const currentRevision = existing ? existing.revision : 0;

      if (!force && typeof expectedRevision === 'number' && expectedRevision !== currentRevision) {
        return {
          conflict: true,
          currentRevision,
          updatedAt: existing?.updatedAt ?? null,
        };
      }

      const nextRevision = currentRevision + 1;
      const updatedAt = new Date().toISOString();
      const nextDoc = {
        version: typeof version === 'number' ? Math.max(version, SCHEMA_VERSION) : SCHEMA_VERSION,
        revision: nextRevision,
        updatedAt,
        state: validation.state,
      };

      if (existing) {
        createRollingBackup(currentRevision);
      }
      writeFileAtomic(dataFilePath, JSON.stringify(nextDoc, null, 2) + '\n');

      return {
        conflict: false,
        revision: nextRevision,
        updatedAt,
      };
    });

    if (result.conflict) {
      return res.status(409).json({
        error: 'CONFLICT',
        message: 'Data was modified in another session. Reload or force save.',
        currentRevision: result.currentRevision,
        updatedAt: result.updatedAt,
      });
    }

    return res.json({
      success: true,
      revision: result.revision,
      updatedAt: result.updatedAt,
    });
  } catch (error) {
    console.error('[API] Error writing db.json:', error);
    return res.status(500).json({ error: 'Failed to write database file' });
  }
});

// API: Handle Image Upload (hardened MIME/magic-byte validation + atomic write)
app.post('/api/upload', (req, res) => {
  const { image, name } = req.body || {};
  if (typeof image !== 'string' || typeof name !== 'string' || !image || !name) {
    return res.status(400).json({ error: 'Missing image or name' });
  }

  try {
    const match = image.match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) {
      return res.status(400).json({ error: 'Invalid image data URI format' });
    }

    const mime = match[1].toLowerCase();
    const allowedExt = ALLOWED_IMAGE_MIMES[mime];
    if (!allowedExt) {
      return res.status(415).json({ error: `Unsupported image type: ${mime}` });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({ error: 'Empty image payload' });
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      return res.status(413).json({ error: 'Image exceeds 10MB limit' });
    }

    const detectedExt = detectImageMagic(buffer);
    if (!detectedExt) {
      return res.status(400).json({ error: 'Invalid or unsupported image binary content' });
    }

    const baseRaw = path.basename(name, path.extname(name));
    const safeBase = baseRaw.replace(/[^a-z0-9_-]/gi, '_').toLowerCase().slice(0, 60) || 'image';
    const fileName = `${Date.now()}-${safeBase}.${detectedExt}`;

    fs.mkdirSync(uploadsDir, { recursive: true });
    const filePath = path.resolve(uploadsDir, fileName);
    if (!filePath.startsWith(uploadsDir + path.sep)) {
      return res.status(400).json({ error: 'Invalid upload path' });
    }

    writeFileAtomic(filePath, buffer);
    return res.json({ url: `/uploads/${fileName}` });
  } catch (error) {
    console.error('[API] Error handling upload:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
});

// API: Inspect / Clean Orphan Uploads
app.get('/api/uploads/orphans', (_req, res) => {
  try {
    const report = findOrphanUploads();
    return res.json(report);
  } catch (error) {
    console.error('[API] Error scanning orphan uploads:', error);
    return res.status(500).json({ error: 'Failed to scan uploads' });
  }
});

app.post('/api/uploads/cleanup', async (req, res) => {
  try {
    const dryRun = Boolean(req.body?.dryRun);
    const result = await withWriteLock(async () => {
      const { orphans, totalBytes } = findOrphanUploads();
      if (!dryRun) {
        for (const item of orphans) {
          const target = path.resolve(uploadsDir, item.fileName);
          if (target.startsWith(uploadsDir + path.sep) && fs.existsSync(target)) {
            fs.unlinkSync(target);
          }
        }
      }
      return { dryRun, deletedCount: orphans.length, freedBytes: totalBytes, files: orphans.map((o) => o.fileName) };
    });
    return res.json(result);
  } catch (error) {
    console.error('[API] Error cleaning orphan uploads:', error);
    return res.status(500).json({ error: 'Failed to clean orphan uploads' });
  }
});

// API: List Rolling Backups
app.get('/api/backups', (_req, res) => {
  try {
    if (!fs.existsSync(backupsDir)) return res.json({ backups: [] });
    const backups = fs
      .readdirSync(backupsDir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => {
        const st = fs.statSync(path.join(backupsDir, name));
        return { name, size: st.size, mtime: st.mtime.toISOString() };
      })
      .sort((a, b) => (a.mtime < b.mtime ? 1 : -1));
    return res.json({ backups });
  } catch (error) {
    console.error('[API] Error listing backups:', error);
    return res.status(500).json({ error: 'Failed to list backups' });
  }
});

// API: BGG Info Lookup (local data + extra info + api.geekdo.com + Wayback/Wikidata fallback)
app.get('/api/bgg-info', async (req, res) => {
  const bggId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
  const liveOnly = req.query.live === '1' || req.query.live === 'true';

  if (!bggId || !/^\d+$/.test(bggId)) {
    return res.status(400).json({ error: 'Missing or invalid BGG ID' });
  }

  let game = null;
  try {
    game = await lookupBggServerInfo(bggId, { liveOnly });
  } catch (error) {
    console.error('[API] Error in /api/bgg-info:', error);
    return res.status(500).json({ error: 'Failed to fetch BGG info' });
  }

  if (game) {
    const duration = game.duration ?? game.playTime ?? '';
    return res.json({
      success: true,
      game: {
        title: game.title || '',
        subtitle: game.subtitle || '',
        publishedYear: game.publishedYear || null,
        players: game.players || '',
        duration,
        playTime: duration,
        weight: game.weight || null,
        imageUrl: game.imageUrl || '',
        bggUrl: game.bggUrl || `https://boardgamegeek.com/boardgame/${bggId}`,
        subtype: game.subtype || '',
      }
    });
  }

  return res.json({ success: false, error: 'Game not found for BGG ID' });
});

// Fallback to index.html for SPA routing (production build)
app.get('*', (req, res) => {
  const indexPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res.status(404).json({ error: `Not found: ${req.path}` });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`Server running at http://0.0.0.0:${port} (DATA_DIR=${DATA_DIR})`);
});
