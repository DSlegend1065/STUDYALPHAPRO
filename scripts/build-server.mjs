import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outFile = path.join(rootDir, 'dist', 'server.mjs');

const protonBundlePath = path.join(rootDir, 'server', 'protonSdk.bundle.mjs');
const protonScriptPath = path.join(__dirname, 'build-proton-sdk.mjs');
const pkgJsonPath = path.join(rootDir, 'package.json');

const needsProtonRebuild = (() => {
  if (!fs.existsSync(protonBundlePath)) return true;
  const bundleMtime = fs.statSync(protonBundlePath).mtimeMs;
  const scriptMtime = fs.statSync(protonScriptPath).mtimeMs;
  const pkgMtime = fs.existsSync(pkgJsonPath) ? fs.statSync(pkgJsonPath).mtimeMs : 0;
  return scriptMtime > bundleMtime || pkgMtime > bundleMtime;
})();

if (needsProtonRebuild) {
  execFileSync(process.execPath, [protonScriptPath], {
    stdio: 'inherit'
  });
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });

await build({
  entryPoints: [path.join(rootDir, 'server.ts')],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info'
});

import { generateStaticLecturesSitemap } from './generate-lectures-sitemap.mjs';

const sizeKb = (fs.statSync(outFile).size / 1024).toFixed(1);
console.log(`Built production Express server bundle: dist/server.mjs (${sizeKb} KB)`);

try {
  await generateStaticLecturesSitemap();
} catch (err) {
  console.warn('Skipped build-time lectures-sitemap.xml refresh:', err?.message || err);
}
