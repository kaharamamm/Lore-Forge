import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onOwnChange } from '../src/main/watch.ts';
import { writeChecked } from '../src/main/write-checked.ts';

const inFolder = (job: (dir: string) => Promise<void>) => async (): Promise<void> => {
  const dir = mkdtempSync(join(tmpdir(), 'lf-write-'));
  try {
    await job(dir);
    assert.deepEqual(readdirSync(dir).filter((n) => n.endsWith('.tmp')), [], 'nothing is left behind');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test('a save goes in when the file is as the edit expected, and is refused when it changed', inFolder(async (dir) => {
  const file = join(dir, 'story', 'a.md');
  await writeChecked(file, 'one', null);
  await writeChecked(file, 'two', 'one');
  assert.equal(readFileSync(file, 'utf8'), 'two');
  writeFileSync(file, 'theirs');
  await assert.rejects(writeChecked(file, 'three', 'two'), /^Error: CHANGED_OUTSIDE/);
  await assert.rejects(writeChecked(file, 'three', null), /^Error: CHANGED_OUTSIDE/);
  assert.equal(readFileSync(file, 'utf8'), 'theirs');
  assert.deepEqual(readdirSync(join(dir, 'story')), ['a.md']);
}));

test('another program writing between the check and the move is noticed, and its text comes back', inFolder(async (dir) => {
  const file = join(dir, 'a.md');
  writeFileSync(file, 'one');
  // The app says it is about to write right after its check: exactly the gap.
  const stop = onOwnChange((full) => { stop(); writeFileSync(full, 'theirs'); });
  await assert.rejects(writeChecked(file, 'mine', 'one'), /^Error: CHANGED_OUTSIDE/);
  assert.equal(readFileSync(file, 'utf8'), 'theirs');
  await writeChecked(file, 'theirs and mine', 'theirs');
  assert.equal(readFileSync(file, 'utf8'), 'theirs and mine');
}));

test('a file another program is still writing is waited for before the save is refused', inFolder(async (dir) => {
  const file = join(dir, 'a.md');
  writeFileSync(file, 'half');
  const t = setTimeout(() => writeFileSync(file, 'half and whole'), 25);
  await assert.rejects(writeChecked(file, 'mine', 'one'), /CHANGED_OUTSIDE/);
  clearTimeout(t);
  assert.equal(readFileSync(file, 'utf8'), 'half and whole');
}));

test('a save after an outside program swapped the file sees the new one', inFolder(async (dir) => {
  const file = join(dir, 'a.md');
  writeFileSync(file, 'one');
  writeFileSync(join(dir, 'b.md'), 'swapped');
  renameSync(join(dir, 'b.md'), file);
  await assert.rejects(writeChecked(file, 'mine', 'one'), /CHANGED_OUTSIDE/);
  assert.equal(readFileSync(file, 'utf8'), 'swapped');
}));
