import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error plain JavaScript script, no types
import { FEEDS, feedYml, writeFeeds } from '../../../scripts/update-feeds.mjs';

const script = join(import.meta.dirname, '..', '..', '..', 'scripts', 'update-feeds.mjs');

/** electron-updater's own reading of a feed and its choice of file, as an installed build makes it. */
interface Found { url: URL; info: { sha512: string } }
const provider = createRequire(import.meta.url)('electron-updater/out/providers/Provider') as {
  parseUpdateInfo(text: string, file: string, url: URL): { version: string };
  resolveFiles(info: unknown, base: URL): Found[];
  findFile(files: Found[], ext: string, not?: string[]): Found | undefined;
};
const filesOf = (yml: string): Found[] => provider.resolveFiles(provider.parseUpdateInfo(yml, 'latest-linux.yml', new URL('https://example.com/latest-linux.yml')), new URL('https://example.com/download/'));

const appImage = { url: 'Lore-Forge-x86_64.AppImage', sha512: 'YXBw', size: 3 };
const deb = { url: 'Lore-Forge-amd64.deb', sha512: 'ZGVi', size: 4 };

test('the Linux feed lists the AppImage and the .deb, so both kinds of install find their update', () => {
  assert.deepEqual(FEEDS['latest-linux.yml'], ['Lore-Forge-x86_64.AppImage', 'Lore-Forge-amd64.deb']);
  const files = filesOf(feedYml('1.3.0', [appImage, deb], '2026-01-01T00:00:00.000Z'));
  // The .deb build (DebUpdater) and the AppImage (AppImageUpdater) ask for their file like this.
  const forDeb = provider.findFile(files, 'deb', ['AppImage', 'rpm', 'pacman']);
  assert.equal(forDeb?.url.href, 'https://example.com/download/Lore-Forge-amd64.deb');
  assert.equal(forDeb?.info.sha512, 'ZGVi');
  assert.equal(provider.findFile(files, 'AppImage', ['rpm', 'deb', 'pacman'])?.url.href, 'https://example.com/download/Lore-Forge-x86_64.AppImage');
});

test('a feed with only the AppImage leaves the .deb build without a file (the 1.1.0 and 1.2.0 feeds)', () => {
  assert.equal(provider.findFile(filesOf(feedYml('1.2.0', [appImage])), 'deb', ['AppImage', 'rpm', 'pacman']), undefined);
});

test('a feed names its version, every file with checksum and size, and the main file', () => {
  assert.equal(
    feedYml('1.3.0', [appImage, deb], '2026-01-01T00:00:00.000Z'),
    [
      'version: 1.3.0', 'files:',
      '  - url: Lore-Forge-x86_64.AppImage', '    sha512: YXBw', '    size: 3',
      '  - url: Lore-Forge-amd64.deb', '    sha512: ZGVi', '    size: 4',
      'path: Lore-Forge-x86_64.AppImage', 'sha512: YXBw', "releaseDate: '2026-01-01T00:00:00.000Z'", '',
    ].join('\n'),
  );
  assert.throws(() => feedYml('1.3.0', []), /at least one file/);
});

test('the command writes the three feeds from the release files, with their real checksums', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lore-feeds-'));
  try {
    for (const name of Object.values(FEEDS as Record<string, string[]>).flat()) writeFileSync(join(dir, name), `contents of ${name}`);
    const out = execFileSync(process.execPath, [script, '1.3.0', dir], { encoding: 'utf8' });
    assert.match(out, /latest-linux\.yml: Lore-Forge-x86_64\.AppImage, Lore-Forge-amd64\.deb/);
    const linux = readFileSync(join(dir, 'latest-linux.yml'), 'utf8');
    assert.match(linux, /^version: 1\.3\.0\n/);
    // sha512 of "contents of Lore-Forge-amd64.deb", base64; the size is its 32 bytes.
    const info = provider.findFile(filesOf(linux), 'deb', ['AppImage'])?.info as { sha512: string; size: number } | undefined;
    assert.equal(info?.size, 32);
    assert.equal(info?.sha512.length, 88);
    assert.match(readFileSync(join(dir, 'latest.yml'), 'utf8'), /path: Lore-Forge-Setup-x64\.exe/);
    assert.match(readFileSync(join(dir, 'latest-mac.yml'), 'utf8'), /url: Lore-Forge-mac-arm64\.dmg/);
    assert.throws(() => writeFeeds('1.3', dir), /X\.Y\.Z/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a release file that is missing stops the command', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lore-feeds-'));
  try {
    assert.throws(() => execFileSync(process.execPath, [script, '1.3.0', dir], { encoding: 'utf8', stdio: 'pipe' }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
