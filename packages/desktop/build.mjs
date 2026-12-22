// Bundles main, preload and renderer with esbuild. Core is bundled from its TypeScript source.
import { build, context } from 'esbuild';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { writeNotices } from './scripts/notices.mjs';

const watch = process.argv.includes('--watch');
// The version About, Updates and the exports name: the release being built (the release workflow sets APP_VERSION),
// else the newest release tag of this checkout, else package.json.
const version = process.env.APP_VERSION || tagVersion() || JSON.parse(await readFile('package.json', 'utf8')).version;
const common = { bundle: true, sourcemap: true, conditions: ['source'], logLevel: 'info', target: 'es2023', define: { __LORE_FORGE_VERSION__: JSON.stringify(version) } };
const configs = [
  // pdfkit stays external: its ESM build locates data files with import.meta.url, which a CJS bundle cannot provide.
  // @lore-forge/pdf itself only uses import.meta when `require` is missing, which never happens in CJS.
  { ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.cjs', platform: 'node', format: 'cjs', external: ['electron', 'electron-updater', 'pdfkit'], logOverride: { 'empty-import-meta': 'silent' } },
  // The `lore` command line, shipped inside the app and run by Electron as plain Node (resources/bin/lore).
  { ...common, entryPoints: ['src/cli.ts'], outfile: 'dist/cli.cjs', platform: 'node', format: 'cjs', sourcemap: false, external: ['pdfkit'], logOverride: { 'empty-import-meta': 'silent' } },
  { ...common, entryPoints: ['src/main/preload.ts'], outfile: 'dist/preload.cjs', platform: 'node', format: 'cjs', external: ['electron'] },
  // The voice process, where the built-in voices speak (an Electron utility process). ONNX Runtime is a native module,
  // so it stays in node_modules.
  { ...common, entryPoints: ['src/voice/voice-process.ts'], outfile: 'dist/voice.cjs', platform: 'node', format: 'cjs', sourcemap: false, external: ['electron', 'onnxruntime-node'] },
  // React Flow runs on Preact through preact/compat.
  // The changelogs (Patch notes in the library) come in as text.
  { ...common, entryPoints: ['src/renderer/main.tsx'], outfile: 'dist/renderer/app.js', platform: 'browser', format: 'iife', jsx: 'automatic', jsxImportSource: 'preact', loader: { '.md': 'text' },
    alias: { react: 'preact/compat', 'react-dom': 'preact/compat', 'react/jsx-runtime': 'preact/jsx-runtime' }, define: { ...common.define, 'process.env.NODE_ENV': '"production"' } },
  // The 3D viewer (three.js), loaded on first use of the 3D model tab, so the app starts without it.
  { ...common, entryPoints: ['src/renderer/viewer/viewer.ts'], outfile: 'dist/renderer/viewer.js', platform: 'browser', format: 'iife', minify: true, sourcemap: false },
];

await mkdir('dist/renderer', { recursive: true });
await cp('src/renderer/index.html', 'dist/renderer/index.html');
await cp('src/renderer/styles.css', 'dist/renderer/styles.css');
// App icon: the SVG for the library and the favicon, the PNG for the window and taskbar (from `npm run icons`).
await cp('src/renderer/icon.svg', 'dist/renderer/icon.svg');
await cp('src/renderer/icon-small.svg', 'dist/renderer/icon-small.svg');
// The studio's logo (About, the library's footer).
await cp('src/renderer/brand', 'dist/renderer/brand', { recursive: true });
await cp('build/icon.png', 'dist/icon.png');
await cp(createRequire(import.meta.url).resolve('@xyflow/react/dist/style.css'), 'dist/renderer/xyflow.css');
await bundleFonts();
// About reads Lore-Forge's own licence and notice, and the open-source parts' licences (written below).
await cp('../../LICENSE', 'dist/LICENSE.txt');
await cp('../../NOTICE', 'dist/NOTICE.txt');

/** The newest vX.Y.Z tag this checkout comes from, without the v; '' outside git or before the first release. */
function tagVersion() {
  try {
    const tag = execFileSync('git', ['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*.[0-9]*.[0-9]*'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return /^v(\d+\.\d+\.\d+)\s*$/.exec(tag)?.[1] ?? '';
  } catch {
    return '';
  }
}

/** Cinzel (SIL OFL 1.1) headings: the woff2 files and their @font-face rules, from @fontsource/cinzel. */
async function bundleFonts() {
  const pkg = dirname(createRequire(import.meta.url).resolve('@fontsource/cinzel/package.json'));
  await mkdir('dist/renderer/fonts', { recursive: true });
  const ranges = JSON.parse(await readFile(join(pkg, 'unicode.json'), 'utf8'));
  let css = '';
  for (const weight of [600, 700]) {
    for (const subset of ['latin-ext', 'latin']) {
      const file = `cinzel-${subset}-${weight}-normal.woff2`;
      css += `@font-face { font-family: 'Cinzel'; font-style: normal; font-display: swap; font-weight: ${weight}; src: url(./fonts/${file}) format('woff2'); unicode-range: ${ranges[subset]}; }\n`;
      await cp(join(pkg, 'files', file), join('dist/renderer/fonts', file));
    }
  }
  await cp(join(pkg, 'LICENSE'), 'dist/renderer/fonts/Cinzel-OFL.txt');
  css += await bundleCoverFonts();
  await writeFile('dist/renderer/fonts.css', css);
}

/**
 * Cover title fonts (SIL OFL 1.1, listed in core/src/fonts.ts) into dist/renderer/fonts/cover: the @fontsource woff2
 * files (latin and latin-ext) for the app, the latin .woff files for the PDF (pdfkit embeds WOFF2 with empty glyphs),
 * and the Liberation TTFs from packages/pdf/fonts, which both use.
 */
async function bundleCoverFonts() {
  const { BUNDLED_FONTS } = await import('../core/src/fonts.ts');
  const pdfRequire = createRequire(new URL('../pdf/package.json', import.meta.url));
  const out = 'dist/renderer/fonts/cover';
  await mkdir(out, { recursive: true });
  let css = '';
  for (const f of BUNDLED_FONTS) {
    for (const weight of f.weights) {
      if (f.source === 'liberation') {
        const file = `${f.family.replace(/\s+/g, '')}-${weight === 700 ? 'Bold' : 'Regular'}.ttf`;
        await cp(join('../pdf/fonts', file), join(out, file));
        css += `@font-face { font-family: '${f.family}'; font-style: normal; font-display: swap; font-weight: ${weight}; src: url(./fonts/cover/${file}) format('truetype'); }\n`;
        continue;
      }
      const pkg = dirname(pdfRequire.resolve(`@fontsource/${f.source}/package.json`));
      const ranges = JSON.parse(await readFile(join(pkg, 'unicode.json'), 'utf8'));
      for (const subset of ['latin-ext', 'latin']) {
        const file = `${f.source}-${subset}-${weight}-normal.woff2`;
        if (!ranges[subset] || !existsSync(join(pkg, 'files', file))) continue;
        await cp(join(pkg, 'files', file), join(out, file));
        css += `@font-face { font-family: '${f.family}'; font-style: normal; font-display: swap; font-weight: ${weight}; src: url(./fonts/cover/${file}) format('woff2'); unicode-range: ${ranges[subset]}; }\n`;
      }
      const woff = `${f.source}-latin-${weight}-normal.woff`;
      if (existsSync(join(pkg, 'files', woff))) await cp(join(pkg, 'files', woff), join(out, woff));
    }
    if (f.source !== 'liberation') await cp(join(dirname(pdfRequire.resolve(`@fontsource/${f.source}/package.json`)), 'LICENSE'), join(out, `${f.source}-OFL.txt`));
  }
  await cp('../pdf/fonts/Liberation-OFL.txt', join(out, 'Liberation-OFL.txt'));
  return css;
}
if (watch) {
  for (const c of configs) await (await context(c)).watch();
  console.log('Watching. Press Ctrl+R in the app to reload after renderer changes (restart for main changes).');
} else {
  const made = await Promise.all(configs.map((c) => build({ ...c, metafile: true })));
  // Only what is really in a bundle counts: esbuild also lists files it read and left out.
  const inputs = made.flatMap((r) => Object.values(r.metafile.outputs).flatMap((o) => Object.entries(o.inputs).filter(([, i]) => i.bytesInOutput > 0).map(([file]) => file)));
  console.log(`${writeNotices('dist/THIRD-PARTY-NOTICES.txt', inputs)} open-source parts in THIRD-PARTY-NOTICES.txt`);
}
