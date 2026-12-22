/** Edits refused because the file changed outside the app: "saved" is only said once they are merged and written. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settleClashes, type Clashes } from '../src/renderer/settle.ts';

/** A clock that only moves when the code waits. */
const bench = (over: Partial<Clashes> = {}) => {
  let time = 0;
  const log: string[] = [];
  const c: Clashes = {
    clashed: new Map([['char-a', 'characters/a.md'], ['story:s.md', 'story/s.md']]),
    merge: async (paths) => { log.push(`merge ${paths.join(' ')}`); return true; },
    write: async () => { log.push('write'); return true; },
    wait: async (ms) => { time += ms; },
    now: () => time,
    ...over,
  };
  return { c, log };
};

test('a refused edit is merged first and written after, then it is settled', async () => {
  const { c, log } = bench();
  assert.equal(await settleClashes(c), true);
  assert.deepEqual(log, ['merge characters/a.md story/s.md', 'write']);
  assert.equal(c.clashed.size, 0);
});

test('files still changing are read again until the merge holds', async () => {
  let tries = 0;
  const { c, log } = bench({ merge: async () => ++tries > 3 });
  assert.equal(await settleClashes(c), true);
  assert.equal(tries, 4);
  assert.deepEqual(log, ['write'], 'nothing is written before the merge');
});

test('a write refused again goes round again', async () => {
  let writes = 0;
  const { c } = bench({ write: async () => { if (++writes === 1) c.clashed.set('char-a', 'characters/a.md'); return true; } });
  assert.equal(await settleClashes(c), true);
  assert.equal(writes, 2);
});

test('it gives up in time and says so: the edit stays waiting', async () => {
  const never = bench({ merge: async () => false });
  assert.equal(await settleClashes(never.c, 1000), false);
  assert.equal(never.c.clashed.size, 2);
  assert.equal(await settleClashes(bench({ write: async () => false }).c), false, 'a file that cannot be written');
});
