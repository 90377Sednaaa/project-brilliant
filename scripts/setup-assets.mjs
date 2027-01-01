import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const PIECE_SETS = ['chessnut', 'merida', 'spatial', 'fantasy', 'pirouetti'];
const PIECE_FILES = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'];

const SOUND_FILES = [
  'Move.mp3',
  'Capture.mp3',
  'Check.mp3',
  'Victory.mp3',
  'Defeat.mp3',
  'Draw.mp3',
  'LowTime.mp3',
];

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function fetchBuffer(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'ProjectBrilliant/0.1 setup-assets' } });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}

async function copyStockfishAssets() {
  const sfDir = path.join(ROOT, 'node_modules', 'stockfish');
  const outDir = path.join(ROOT, 'apps', 'web', 'public', 'engine');
  await ensureDir(outDir);

  let found = [];
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (/^stockfish-\d+(?:-lite)?(?:-single)?\.(js|wasm)$/i.test(entry.name)) {
        found.push(full);
      }
    }
  }

  try {
    await walk(sfDir);
  } catch (err) {
    console.warn('Could not scan node_modules/stockfish:', err.message);
  }

  if (found.length === 0) {
    console.warn('No lite stockfish files found in node_modules/stockfish. Listing top-level entries:');
    const entries = await fs.readdir(sfDir);
    console.warn(entries);
    try {
      const binEntries = await fs.readdir(path.join(sfDir, 'bin'));
      console.warn('bin/:', binEntries);
    } catch {
      // ignore
    }
    return [];
  }

  const copied = [];
  for (const src of found) {
    const name = path.basename(src);
    const dest = path.join(outDir, name);
    await fs.copyFile(src, dest);
    const stat = await fs.stat(dest);
    copied.push({ name, bytes: stat.size });
  }
  console.log('Stockfish assets copied:', copied);
  return copied;
}

async function downloadPieces() {
  const baseDir = path.join(ROOT, 'apps', 'web', 'public', 'pieces');
  let count = 0;

  for (const set of PIECE_SETS) {
    const setDir = path.join(baseDir, set);
    await ensureDir(setDir);
    await Promise.all(
      PIECE_FILES.map(async (piece) => {
        const dest = path.join(setDir, `${piece}.svg`);
        const url = `https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/${set}/${piece}.svg`;
        const buf = await fetchBuffer(url);
        if (buf.length < 100) {
          throw new Error(`Downloaded SVG too small (${buf.length} bytes): ${url}`);
        }
        await fs.writeFile(dest, buf);
        count++;
      })
    );
  }
  console.log(`Downloaded ${count} SVG piece files across ${PIECE_SETS.length} open-licensed sets.`);
}

async function downloadSounds() {
  const packs = [
    { local: 'classic', remote: 'sfx' },
    { local: 'piano', remote: 'piano' },
  ];
  let count = 0;

  const notifyUrl = 'https://raw.githubusercontent.com/lichess-org/lila/master/public/sound/sfx/GenericNotify.mp3';
  const notifyBuf = await fetchBuffer(notifyUrl);
  if (notifyBuf.length < 1000) {
    throw new Error(`GenericNotify.mp3 unexpectedly small (${notifyBuf.length} bytes)`);
  }

  for (const pack of packs) {
    const packDir = path.join(ROOT, 'apps', 'web', 'public', 'sounds', pack.local);
    await ensureDir(packDir);
    await Promise.all(
      SOUND_FILES.map(async (file) => {
        const dest = path.join(packDir, file);
        const url = `https://raw.githubusercontent.com/lichess-org/lila/master/public/sound/${pack.remote}/${file}`;
        const buf = await fetchBuffer(url);
        if (buf.length < 1000) {
          throw new Error(`Downloaded MP3 unexpectedly small or symlink (${buf.length} bytes): ${url}`);
        }
        await fs.writeFile(dest, buf);
        count++;
      })
    );
    // Checkmate.mp3 in both packs points to its own AGPLv3+ Check.mp3; Confirmation.mp3 points to sfx/GenericNotify.mp3.
    // Error.mp3 and OutOfBound.mp3 symlink to non-free ../standard/ and are deliberately excluded.
    await fs.copyFile(path.join(packDir, 'Move.mp3'), path.join(packDir, 'Castle.mp3'));
    await fs.copyFile(path.join(packDir, 'Move.mp3'), path.join(packDir, 'Promote.mp3'));
    await fs.copyFile(path.join(packDir, 'Check.mp3'), path.join(packDir, 'Checkmate.mp3'));
    await fs.writeFile(path.join(packDir, 'Confirmation.mp3'), notifyBuf);
    count += 4;
  }
  console.log(`Downloaded ${count} real recorded AGPLv3+ audio files across 2 packs (zero non-free files).`);
}

async function buildEcoOpenings() {
  const letters = ['a', 'b', 'c', 'd', 'e'];
  const tuples = [];

  for (const l of letters) {
    const url = `https://raw.githubusercontent.com/lichess-org/chess-openings/master/${l}.tsv`;
    const buf = await fetchBuffer(url);
    const lines = buf.toString('utf8').split(/\r?\n/).slice(1);
    for (const line of lines) {
      if (!line.trim()) continue;
      const [eco, name, pgn] = line.split('\t');
      if (!eco || !name || !pgn) continue;
      const moves = pgn
        .replace(/\d+\.(\.\.)?/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!moves) continue;
      tuples.push([eco.trim(), name.trim(), moves]);
    }
  }

  const outDir = path.join(ROOT, 'packages', 'chess-core', 'src', 'data');
  await ensureDir(outDir);
  const outTs = path.join(outDir, 'eco-openings.ts');
  const content = `// Auto-generated by scripts/setup-assets.mjs from lichess-org/chess-openings (CC0 1.0)\nexport const ECO_OPENINGS: ReadonlyArray<readonly [string, string, string]> = ${JSON.stringify(tuples)};\n`;
  await fs.writeFile(outTs, content, 'utf8');
  const stat = await fs.stat(outTs);
  console.log(`Generated eco-openings.ts with ${tuples.length} openings (${Math.round(stat.size / 1024)} KB).`);
}

async function main() {
  const engineOnly = process.argv.includes('--engine');
  await copyStockfishAssets();
  if (engineOnly) {
    console.log('Stockfish engine asset setup complete.');
    return;
  }
  await downloadPieces();
  await downloadSounds();
  await buildEcoOpenings();
  console.log('Asset setup complete.');
}

main().catch((err) => {
  console.error('Asset setup failed:', err);
  process.exit(1);
});
