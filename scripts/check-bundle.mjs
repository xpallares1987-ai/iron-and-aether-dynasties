import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const INDEX_HTML = path.join(DIST_DIR, 'index.html');
const ASSETS_DIR = path.join(DIST_DIR, 'assets');

// Heavy subsystems and optional vendor libraries that MUST remain lazy-loaded
// (never present in dist/index.html <script> or <link rel="modulepreload"> tags).
const MUST_STAY_LAZY_PREFIXES = [
  'vendor-three-',
  'vendor-d3-',
  'vendor-peerjs-',
  'Renderer3D-',
  'CodexModal-',
  'WorldCampaignUI-',
  'MapEditor-',
  'PostMatchScoreboard-',
  'SkirmishLobbyModal-',
  'ReplayViewer-',
  'LobbyUI-',
  'PeerConnection-',
  'HallOfValorModal-',
  'AITournamentModal-',
  'AITournamentManager-',
  'SpectatorArmyHUD-',
  'DoctrineModalController-',
  'DiplomacyModalController-',
  'RecipeBookController-',
];

const MAX_CHUNK_KB = 700;

if (!fs.existsSync(INDEX_HTML) || !fs.existsSync(ASSETS_DIR)) {
  console.error('[check-bundle] dist/ not found. Run `npm run build` or `npm run build:analyze` first.');
  process.exit(1);
}

const html = fs.readFileSync(INDEX_HTML, 'utf8');
const initialAssets = new Set();
for (const match of html.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)) {
  initialAssets.add(match[1]);
}

const allJsFiles = fs
  .readdirSync(ASSETS_DIR)
  .filter((f) => f.endsWith('.js'))
  .map((file) => {
    const buf = fs.readFileSync(path.join(ASSETS_DIR, file));
    const gzip = zlib.gzipSync(buf);
    return {
      file,
      rawKb: buf.length / 1024,
      gzipKb: gzip.length / 1024,
      initial: initialAssets.has(file),
    };
  })
  .sort((a, b) => b.rawKb - a.rawKb);

let initialRaw = 0;
let initialGzip = 0;
let lazyRaw = 0;
let lazyGzip = 0;
const violations = [];

console.log('\n=== Initial Startup Chunks (loaded/preloaded by index.html) ===');
for (const chunk of allJsFiles.filter((c) => c.initial)) {
  initialRaw += chunk.rawKb;
  initialGzip += chunk.gzipKb;
  console.log(`  [INIT] ${chunk.file.padEnd(42)} ${chunk.rawKb.toFixed(2).padStart(8)} kB  (gzip ${chunk.gzipKb.toFixed(2).padStart(7)} kB)`);
  for (const prefix of MUST_STAY_LAZY_PREFIXES) {
    if (chunk.file.startsWith(prefix)) {
      violations.push(`Lazy chunk leaked into initial preload: ${chunk.file}`);
    }
  }
  if (chunk.rawKb > MAX_CHUNK_KB) {
    violations.push(`Chunk exceeds ${MAX_CHUNK_KB} kB budget: ${chunk.file} (${chunk.rawKb.toFixed(2)} kB)`);
  }
}

console.log('\n=== On-Demand Lazy Chunks (dynamic import) ===');
for (const chunk of allJsFiles.filter((c) => !c.initial)) {
  lazyRaw += chunk.rawKb;
  lazyGzip += chunk.gzipKb;
  console.log(`  [LAZY] ${chunk.file.padEnd(42)} ${chunk.rawKb.toFixed(2).padStart(8)} kB  (gzip ${chunk.gzipKb.toFixed(2).padStart(7)} kB)`);
  if (chunk.rawKb > MAX_CHUNK_KB) {
    violations.push(`Lazy chunk exceeds ${MAX_CHUNK_KB} kB budget: ${chunk.file} (${chunk.rawKb.toFixed(2)} kB)`);
  }
}

console.log('\n=== Summary ===');
console.log(`  Initial JS total : ${initialRaw.toFixed(2)} kB raw  |  ${initialGzip.toFixed(2)} kB gzip  (${allJsFiles.filter((c) => c.initial).length} chunks)`);
console.log(`  Lazy JS total    : ${lazyRaw.toFixed(2)} kB raw  |  ${lazyGzip.toFixed(2)} kB gzip  (${allJsFiles.filter((c) => !c.initial).length} chunks)`);
console.log(`  Combined JS total: ${(initialRaw + lazyRaw).toFixed(2)} kB raw  |  ${(initialGzip + lazyGzip).toFixed(2)} kB gzip  (${allJsFiles.length} chunks)`);

if (violations.length > 0) {
  console.error('\n[check-bundle] FAILED with violations:');
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.log('\n[check-bundle] PASS: All heavy optional subsystems are lazy-loaded and all chunks are within budget.');
