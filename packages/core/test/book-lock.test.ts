import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCK_FILE, withBookLock, writeChecked, writeWhole } from '../src/node.ts';

const node = fileURLToPath(new URL('../src/node.ts', import.meta.url));
const temp = (): string => mkdtempSync(join(tmpdir(), 'lf-lock-'));

test('two programs adding to one file at the same time lose nothing', async () => {
  const dir = temp();
  const file = join(dir, 'list.txt');
  writeFileSync(file, '');
  const code = `import { withBookLock, writeWhole } from ${JSON.stringify(new URL('../src/node.ts', import.meta.url).href)};
    import { readFile } from 'node:fs/promises';
    const [dir, file, who] = process.argv.slice(1);
    for (let i = 0; i < 40; i++) await withBookLock(dir, async () => writeWhole(file, (await readFile(file, 'utf8')) + who + i + '\\n'));`;
  const run = (who: string) => new Promise<void>((done, fail) => {
    const p = spawn(process.execPath, ['--conditions=source', '--input-type=module', '-e', code, dir, file, who], { stdio: ['ignore', 'inherit', 'inherit'] });
    p.on('exit', (c) => (c === 0 ? done() : fail(new Error(`exit ${c}`))));
  });
  assert.ok(existsSync(node));
  await Promise.all([run('a'), run('b')]);
  const lines = readFileSync(file, 'utf8').trim().split('\n');
  assert.equal(lines.length, 80);
  assert.equal(new Set(lines).size, 80);
  assert.deepEqual(readdirSync(dir), ['list.txt'], 'the lock and the temporary files are gone');
  rmSync(dir, { recursive: true, force: true });
});

test('a lock left by a program that ended is taken over; a failed change gives its lock back', async () => {
  const dir = temp();
  writeFileSync(join(dir, LOCK_FILE), '1-left');
  const t0 = Date.now();
  assert.equal(await withBookLock(dir, async () => 'done'), 'done');
  assert.ok(Date.now() - t0 >= 3500, 'not before it is clear nobody holds it');
  await assert.rejects(withBookLock(dir, async () => { throw new Error('no'); }), /no/);
  assert.deepEqual(readdirSync(dir), []);
  rmSync(dir, { recursive: true, force: true });
});

test('a folder that is gone does not stop the change, and a whole write leaves only the file', async () => {
  const dir = temp();
  assert.equal(await withBookLock(join(dir, 'gone'), async () => 1), 1);
  await writeWhole(join(dir, 'x', 'a.md'), 'text');
  assert.deepEqual(readdirSync(join(dir, 'x')), ['a.md']);
  rmSync(dir, { recursive: true, force: true });
});

test('a lock of a program that no longer runs goes at once; one that still runs is waited for', async () => {
  const dir = temp();
  const ended = spawn(process.execPath, ['-e', '']);
  await new Promise((r) => ended.on('exit', r));
  writeFileSync(join(dir, LOCK_FILE), `${hostname()}/${ended.pid}/abc`);
  const t0 = Date.now();
  await withBookLock(dir, async () => undefined);
  assert.ok(Date.now() - t0 < 3000);
  // This very process runs: its lock is left alone for longer than a lock without a sign of life.
  writeFileSync(join(dir, LOCK_FILE), `${hostname()}/${process.pid}/abc`);
  let done = false;
  const waiting = withBookLock(dir, async () => { done = true; });
  await new Promise((r) => setTimeout(r, 6000));
  assert.equal(done, false);
  rmSync(join(dir, LOCK_FILE));
  await waiting;
  assert.equal(done, true);
  rmSync(dir, { recursive: true, force: true });
});

test('a read-only file is not replaced', async () => {
  const dir = temp();
  const file = join(dir, 'a.md');
  writeFileSync(file, 'kept');
  chmodSync(file, 0o444);
  if (process.getuid?.() !== 0) {
    await assert.rejects(writeWhole(file, 'new'));
    await assert.rejects(writeChecked(file, 'new', 'kept'));
    assert.equal(readFileSync(file, 'utf8'), 'kept');
  }
  chmodSync(file, 0o644);
  rmSync(dir, { recursive: true, force: true });
});
