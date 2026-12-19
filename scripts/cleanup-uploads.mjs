import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(rootDir, 'data');
const dbPath = path.join(dataDir, 'db.json');
const uploadsDir = path.join(dataDir, 'uploads');

const shouldDelete = process.argv.includes('--delete');

if (!fs.existsSync(dbPath)) {
  console.error(`Database file not found: ${dbPath}`);
  process.exit(1);
}
if (!fs.existsSync(uploadsDir)) {
  console.log(`Uploads directory does not exist: ${uploadsDir}`);
  process.exit(0);
}

const db = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
const state = db?.state || {};
const referenced = new Set();

const recordUrl = (url) => {
  if (typeof url === 'string' && url.startsWith('/uploads/')) {
    referenced.add(path.basename(url.slice('/uploads/'.length)));
  }
};

for (const g of state.games || []) recordUrl(g.imageUrl);
for (const p of state.players || []) recordUrl(p.imageUrl);
for (const l of state.logs || []) {
  for (const u of l.imageUrls || []) recordUrl(u);
}

// Preserve files referenced by static HTML retrospective/chronicle reports
const htmlCandidates = [
  path.join(rootDir, '2026-annual-retrospective.html'),
  path.join(rootDir, '2026-youtube-slide-deck.html'),
  path.join(rootDir, 'dice-five-2026-chronicle.html'),
  path.join(rootDir, 'public/dice-five-2026-chronicle.html'),
];
for (const htmlFile of htmlCandidates) {
  if (!fs.existsSync(htmlFile)) continue;
  const content = fs.readFileSync(htmlFile, 'utf-8');
  for (const m of content.matchAll(/(?:\/|^|["'])uploads\/([^"'?#\s<>]+)/g)) {
    if (m[1]) referenced.add(path.basename(m[1]));
  }
}

const files = fs.readdirSync(uploadsDir).filter((f) => !f.startsWith('.'));
const orphans = [];
let totalBytes = 0;

for (const fileName of files) {
  const fullPath = path.join(uploadsDir, fileName);
  const st = fs.statSync(fullPath);
  if (!st.isFile()) continue;
  if (!referenced.has(fileName)) {
    orphans.push({ fileName, fullPath, size: st.size });
    totalBytes += st.size;
  }
}

console.log(`Scanned ${files.length} files in ${uploadsDir}`);
console.log(`Referenced: ${files.length - orphans.length}, Orphans: ${orphans.length} (${(totalBytes / 1024 / 1024).toFixed(2)} MB)`);

if (orphans.length === 0) {
  process.exit(0);
}

for (const o of orphans) {
  console.log(`  ${shouldDelete ? '[DELETE]' : '[DRY-RUN]'} ${o.fileName} (${(o.size / 1024).toFixed(1)} KB)`);
  if (shouldDelete) {
    fs.unlinkSync(o.fullPath);
  }
}

if (!shouldDelete) {
  console.log('\nRun with --delete to remove these unreferenced files.');
} else {
  console.log(`\nRemoved ${orphans.length} orphan upload(s), freed ${(totalBytes / 1024 / 1024).toFixed(2)} MB.`);
}
