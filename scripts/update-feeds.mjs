#!/usr/bin/env node
// The self-updater's feed files for a release: latest.yml (Windows), latest-linux.yml and latest-mac.yml, pointed at
// the stable file names the release publishes. electron-updater reads them from the newest GitHub release.
//
//   node scripts/update-feeds.mjs 1.3.0 [folder]    writes the three files into the folder with the release's files
//
// Every package an installed build can update itself from must be listed under `files`. On Linux that is the AppImage
// and the .deb: the .deb build looks for a file ending in .deb, and with only the AppImage listed its download failed
// with "Cannot read properties of undefined (reading 'info')" (1.1.0 and 1.2.0).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Feed file -> the release's files it lists; the first is the main one (`path`). */
export const FEEDS = {
  'latest.yml': ['Lore-Forge-Setup-x64.exe'],
  'latest-linux.yml': ['Lore-Forge-x86_64.AppImage', 'Lore-Forge-amd64.deb'],
  'latest-mac.yml': ['Lore-Forge-mac-x64.dmg', 'Lore-Forge-mac-arm64.dmg'],
};

/** What a feed says about one file: its name, checksum (sha512, base64) and size in bytes. */
export function fileMeta(file) {
  const buf = readFileSync(file);
  return { url: basename(file), sha512: createHash('sha512').update(buf).digest('base64'), size: buf.length };
}

/** The text of one feed file. `files`: [{url, sha512, size}], the main file first. */
export function feedYml(version, files, releaseDate = new Date().toISOString()) {
  if (!files.length) throw new Error('A feed needs at least one file.');
  const lines = [`version: ${version}`, 'files:'];
  for (const f of files) lines.push(`  - url: ${f.url}`, `    sha512: ${f.sha512}`, `    size: ${f.size}`);
  lines.push(`path: ${files[0].url}`, `sha512: ${files[0].sha512}`, `releaseDate: '${releaseDate}'`);
  return `${lines.join('\n')}\n`;
}

/** Writes every feed file into `dir`, which holds the release's files under their stable names. */
export function writeFeeds(version, dir = '.', releaseDate = new Date().toISOString()) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Not an X.Y.Z version: ${version}`);
  for (const [feed, names] of Object.entries(FEEDS)) {
    writeFileSync(join(dir, feed), feedYml(version, names.map((n) => fileMeta(join(dir, n))), releaseDate));
  }
  return Object.keys(FEEDS);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [version = '', dir = '.'] = process.argv.slice(2);
    for (const feed of writeFeeds(version, dir)) console.log(`${feed}: ${FEEDS[feed].join(', ')}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
