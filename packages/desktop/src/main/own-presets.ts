/**
 * The user's own ready styles and book starts: writing and picture styles saved in World settings, and starts saved
 * from a book for New book. They sit next to the built-in ones and are kept in the app's data folder
 * (own-presets.json), so every book on this computer can use them.
 */
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, ipcMain } from 'electron';
import type { OwnPresets } from '../shared/api.ts';
import { cleanOwnPresets } from '../shared/own-presets.ts';

const FILE = 'own-presets.json';

export async function readOwnPresets(dataDir: string): Promise<OwnPresets> {
  try {
    return cleanOwnPresets(JSON.parse(await readFile(join(dataDir, FILE), 'utf8')));
  } catch {
    return { writing: [], picture: [], starts: [] };
  }
}

/** Written whole to a side file first, so a crash mid-write never leaves half a file. */
export async function writeOwnPresets(dataDir: string, next: unknown): Promise<OwnPresets> {
  const clean = cleanOwnPresets(next);
  const path = join(dataDir, FILE);
  await writeFile(`${path}.tmp`, `${JSON.stringify(clean, null, 2)}\n`, 'utf8');
  await rename(`${path}.tmp`, path);
  return clean;
}

export function registerOwnPresets(): void {
  ipcMain.handle('ownPresets', () => readOwnPresets(app.getPath('userData')));
  ipcMain.handle('saveOwnPresets', (_e, next: unknown) => writeOwnPresets(app.getPath('userData'), next));
}
