/** The app's own settings files: a damaged one is read from its copy, never emptied. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJsonFile as readFrom, writeJsonFile } from '../src/main/json-file.ts';

test('a settings file cut short is read from its copy, and the next save makes both whole', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lore-json-'));
  const file = join(dir, 'deeper', 'settings.json');
  const readJsonFile = (f: string) => readFrom(f, (v) => !Array.isArray(v));
  assert.equal(await readJsonFile(file), undefined, 'not there yet');
  await writeJsonFile(file, { language: 'tr', worldsDir: 'D:/Books' });
  assert.deepEqual(await readJsonFile(file), { language: 'tr', worldsDir: 'D:/Books' });
  for (const broken of ['', '{"language": "t', '\0\0\0\0', 'null', '0', '[]']) {
    await writeFile(file, broken);
    assert.deepEqual(await readJsonFile(file), { language: 'tr', worldsDir: 'D:/Books' });
    await writeJsonFile(file, (await readJsonFile(file))!);
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { language: 'tr', worldsDir: 'D:/Books' }, 'the file is whole again');
  }
  assert.deepEqual((await readdir(join(dir, 'deeper'))).sort(), ['settings.json', 'settings.json.bak'], 'no temporary file is left');
  // Deleted on purpose: a fresh start, not the old settings back.
  await rm(file);
  assert.equal(await readJsonFile(file), undefined);
  await writeFile(file, '{');
  await writeFile(`${file}.bak`, '{');
  assert.equal(await readJsonFile(file), undefined, 'both damaged');
  await rm(dir, { recursive: true });
});
