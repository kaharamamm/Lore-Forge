/**
 * The app's own small JSON files (settings.json, the recent books): written whole, never half, with a second copy next
 * to each (.bak). When the file is damaged (a power cut, a full disk, a tool that cut it short) or cannot be read, the
 * copy is used, so one bad file never empties the settings. A file that is not there is simply not there: deleting it
 * still starts afresh. No Electron, so it is tested by itself (test/json-file.test.ts).
 */
import { readFile } from 'node:fs/promises';
import { writeWhole } from '@lore-forge/core/node';

const backupOf = (file: string): string => `${file}.bak`;

/** These files hold an object or a list; anything else (null, a number, the other of the two) is damage too. */
function parsed(text: string, right: (value: object) => boolean): object | undefined {
  try {
    const value = JSON.parse(text) as unknown;
    return typeof value === 'object' && value !== null && right(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** The file's value; undefined when it is not there, or when neither it nor its copy can be used. */
export async function readJsonFile(file: string, right: (value: object) => boolean): Promise<object | undefined> {
  try {
    const value = parsed(await readFile(file, 'utf8'), right);
    if (value) return value;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
  }
  // Only read, not put back: the next save writes both, and a repair here could undo a save made at the same moment.
  return parsed(await readFile(backupOf(file), 'utf8').catch(() => ''), right);
}

export async function writeJsonFile(file: string, value: object): Promise<void> {
  const text = JSON.stringify(value, null, 2);
  await writeWhole(file, text);
  // The copy is only a safety net: a save never fails because of it.
  await writeWhole(backupOf(file), text).catch(() => undefined);
}
