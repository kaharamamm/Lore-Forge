/**
 * THIRD-PARTY-NOTICES.txt: every open-source part the app ships, with its licence text. The npm packages are the ones
 * esbuild put into the bundles (its list of inputs, so a library that is only a devDependency is in too), the ones
 * `npm ls` gives for the workspaces the app is made of (desktop, core, pdf, mcp), the Cinzel font and Electron; the
 * parts that are not npm packages (the voices, their pronunciation data, the cover fonts) are added from their own
 * licence files. A package without a licence file has its text in licences/ (from its official repository); a part
 * with no text at all stops the build. About → Open-source licences shows the file. build.mjs writes it into dist/.
 */
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(desktop, '..', '..');

/** Shipped, but neither bundled by esbuild nor in `npm ls --omit=dev`. Type packages (@types/*) ship no code and are left out. */
const COPIED = ['@fontsource/cinzel', 'electron'];

/** Licence texts of the packages that come without one, in licences/. */
const KEPT = {
  brotli: ['brotli-LICENSE.txt'],
  dfa: ['dfa-LICENSE.txt'],
  fontkit: ['fontkit-LICENSE.txt'],
  'lazy-val': ['lazy-val-LICENSE.txt'],
  'onnxruntime-common': ['onnxruntime-LICENSE.txt'],
  'onnxruntime-node': ['onnxruntime-LICENSE.txt', 'onnxruntime-ThirdPartyNotices.txt'],
};

/** Parts that are not npm packages: a name, what it is for, its licence and the files with its licence text. */
const OTHER = [
  { name: 'Kokoro-82M voices', version: '1.0', license: 'Apache-2.0', files: ['licences/kokoro-LICENSE.txt', 'licences/kokoro-NOTICE.txt'] },
  { name: 'Misaki pronunciation dictionaries, NRL letter-to-sound rules (HeadTTS)', version: '', license: 'Apache-2.0 / MIT', files: ['voice-data/LICENSE.txt', 'voice-data/NOTICE.txt'] },
  { name: 'Liberation Sans and Serif fonts', version: '2', license: 'OFL-1.1', files: ['../pdf/fonts/Liberation-OFL.txt'] },
];

function readPart(dir) {
  const file = join(dir, 'package.json');
  if (!existsSync(file)) return null;
  const p = JSON.parse(readFileSync(file, 'utf8'));
  if (!p.name || !p.version || p.name.startsWith('@lore-forge/') || p.name.startsWith('@types/') || p.name === 'lore-forge') return null;
  const license = typeof p.license === 'string' ? p.license : (p.license?.type ?? p.licenses?.map((l) => l.type).join(' OR ') ?? 'see the package');
  const names = readdirSync(dir);
  const texts = [names.find((f) => /^(licen[cs]e|copying)(\.|-|$)/i.test(f)), names.find((f) => /^notice(\.|$)/i.test(f))]
    .filter(Boolean)
    .map((f) => readFileSync(join(dir, f), 'utf8').trim());
  if (!texts.length) for (const f of KEPT[p.name] ?? []) texts.push(readFileSync(join(desktop, 'licences', f), 'utf8').trim());
  return { name: p.name, version: p.version, license, text: texts.join('\n\n') || null };
}

/** The folder of the npm package a bundled file is in; '' for the app's own files. */
const packageDir = (file) => /^.*node_modules\/(?:@[^/]+\/)?[^/]+/.exec(file.replaceAll('\\', '/'))?.[0] ?? '';

function npmDirs(inputs) {
  const dirs = new Set(inputs.map(packageDir).filter(Boolean).map((d) => resolve(desktop, d)));
  for (const ws of ['packages/desktop', 'packages/core', 'packages/pdf', 'packages/mcp']) {
    let out = '';
    try {
      out = execSync(`npm ls -w ${ws} --omit=dev --all --parseable`, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (e) {
      out = String(e.stdout ?? ''); // npm ls exits 1 on a peer-dependency note but still lists everything
    }
    for (const line of out.split(/\r?\n/)) if (line.trim()) dirs.add(line.trim());
  }
  for (const name of COPIED) dirs.add(join(root, 'node_modules', name));
  return [...dirs];
}

/** `inputs`: the files esbuild bundled (relative to packages/desktop). */
export function writeNotices(outFile, inputs) {
  const parts = new Map();
  for (const dir of npmDirs(inputs)) {
    const part = readPart(dir);
    if (part) parts.set(`${part.name}@${part.version}`, part);
  }
  for (const o of OTHER) {
    const texts = o.files.map((f) => join(desktop, f)).filter((f) => existsSync(f)).map((f) => readFileSync(f, 'utf8').trim());
    parts.set(o.name, { name: o.name, version: o.version, license: o.license, text: texts.join('\n\n') || null });
  }
  const sorted = [...parts.values()].sort((a, b) => a.name.localeCompare(b.name));
  const without = sorted.filter((p) => !p.text).map((p) => `${p.name} ${p.version}`);
  if (without.length) throw new Error(`No licence text for ${without.join(', ')}: put it in packages/desktop/licences and KEPT in scripts/notices.mjs.`);
  const licence = readFileSync(join(root, 'LICENSE'), 'utf8').split('\n')[0].trim();
  const rule = '-'.repeat(72);
  const out = [
    'Open-source parts of Lore-Forge',
    '===============================',
    '',
    `Lore-Forge itself is under the ${licence} (see LICENSE). It is built with the software below, each part under its`,
    'own licence. Electron also ships Chromium and Node.js; their licences are in LICENSES.chromium.html next to the',
    'Lore-Forge program.',
    '',
    `Parts: ${sorted.length}`,
    '',
    ...sorted.flatMap((p) => [rule, `${p.name}${p.version ? ` ${p.version}` : ''} (${p.license})`, rule, '', p.text, '']),
  ].join('\n');
  writeFileSync(outFile, out, 'utf8');
  return sorted.length;
}
