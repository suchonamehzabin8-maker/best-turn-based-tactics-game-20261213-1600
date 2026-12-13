// main.ts — hand-in builder for Cinder Banner.
// Copies game/ and screenshots/ beside this file into the output directory
// (MAKEFUN_OUTPUT_DIR, default /output) and writes dossier.json there.
// Node standard library only; runs bare under Node 22.18+.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out: string = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

function copyTreeInto(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true, force: true });
}

function emptyDirectory(dir: string): void {
  // Remove the contents, never the directory itself (it may be a mount point).
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function main(): void {
  mkdirSync(out, { recursive: true });
  emptyDirectory(out);
  copyTreeInto(join(here, 'game'), join(out, 'game'));
  copyTreeInto(join(here, 'screenshots'), join(out, 'screenshots'));
  const dossier: string = buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log('Cinder Banner hand-in written to ' + out);
}

try {
  main();
} catch (err) {
  if (err instanceof DossierError) {
    console.error('Dossier error: ' + err.message);
    process.exit(1);
  }
  throw err;
}
