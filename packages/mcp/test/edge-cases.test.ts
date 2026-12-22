/** Edge cases found in the December 2026 bug hunt, through the MCP tools: each test is one fault that is now fixed. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createWorld, loadWorld } from '@lore-forge/core/node';
import { exportBook, loadWorld as loadBook, saveChapter as saveBookChapter, withBook } from '../src/books.ts';
import { createServer } from '../src/server.ts';
import { connectToml, tomlConnected } from '../src/clients.ts';

const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function book() {
  const root = await mkdtemp(join(tmpdir(), 'lore-edge-'));
  const server = createServer({ dataDir: join(root, 'data'), defaultWorldsDir: join(root, 'worlds'), sampleDir: null });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const text = (r.content as { text: string }[])[0]!.text;
    return { error: !!r.isError, text, json: () => JSON.parse(text) as Record<string, any> };
  };
  const made = (await call('create_book', { name: 'Edge' })).json();
  return { root, dir: made.book.dir as string, call, done: () => rm(root, { recursive: true, force: true }) };
}

test('save_entries: the same entry twice in one call is one change, and an id differing only in case never overwrites', async () => {
  const b = await book();
  try {
    await b.call('save_entries', { book: 'Edge', entries: [{ type: 'character', name: 'Pip' }] });
    const r = await b.call('save_entries', { book: 'Edge', entries: [{ type: 'character', name: 'Pip', summary: 'First' }, { type: 'character', name: 'Pip', race: 'Second' }, { type: 'item', name: 'Lamp' }, { type: 'item', name: 'Lamp' }] });
    assert.equal(r.error, false, r.text);
    const w = await loadWorld(b.dir);
    const pip = w.entries.find((e) => e.name === 'Pip') as unknown as Record<string, unknown>;
    assert.equal(pip['summary'], 'First');
    assert.equal(pip['race'], 'Second');
    assert.equal(w.entries.filter((e) => e.name === 'Lamp').length, 1);
    await b.call('save_entries', { book: 'Edge', entries: [{ id: 'Char-Pip', type: 'character', name: 'Other' }] });
    const again = await loadWorld(b.dir);
    assert.ok(again.entries.some((e) => e.name === 'Pip'), 'Pip is still there');
    assert.ok(again.entries.some((e) => e.name === 'Other'));
  } finally {
    await b.done();
  }
});

test('chapters: a title made of digits is that chapter, a new chapter at number 1 goes first, and overlapping finds are ambiguous', async () => {
  const b = await book();
  try {
    await b.call('write_chapter', { book: 'Edge', title: 'Start', text: 'One.' });
    await b.call('write_chapter', { book: 'Edge', title: '1984', text: 'Big brother.' });
    assert.match((await b.call('read_story', { book: 'Edge', chapter: '1984' })).text, /Big brother/);
    await b.call('write_chapter', { book: 'Edge', title: 'Zero Hour', text: 'Before all.', number: 1 });
    const list = (await b.call('read_story', { book: 'Edge' })).json().chapters.map((c: { title: string }) => c.title);
    assert.deepEqual(list, ['Zero Hour', 'Start', '1984']);
    await b.call('write_chapter', { book: 'Edge', title: 'Aaa', text: 'aaa' });
    const r = await b.call('edit_chapter', { book: 'Edge', chapter: 'Aaa', edits: [{ find: 'aa', replace: 'b' }] });
    assert.equal(r.error, true);
    assert.match(r.text, /2 times/);
  } finally {
    await b.done();
  }
});

test('parallel changes to one book are all kept', async () => {
  const b = await book();
  try {
    await b.call('write_chapter', { book: 'Edge', title: 'Two', text: 'alpha one.\n\nbeta two.\n' });
    const rs = await Promise.all([
      b.call('edit_chapter', { book: 'Edge', chapter: 'Two', edits: [{ find: 'alpha', replace: 'ALPHA' }] }),
      b.call('edit_chapter', { book: 'Edge', chapter: 'Two', edits: [{ find: 'beta', replace: 'BETA' }] }),
    ]);
    assert.ok(rs.every((r) => !r.error));
    assert.match((await b.call('read_story', { book: 'Edge', chapter: 'Two' })).text, /ALPHA one\.[\s\S]*BETA two\./);
  } finally {
    await b.done();
  }
});

test('delete_entry asks which one when two entries share the name; a new entry never takes over old pictures', async () => {
  const b = await book();
  try {
    await b.call('save_entries', { book: 'Edge', entries: [{ type: 'character', name: 'Mr Camel' }, { type: 'item', name: 'Mr Camel' }] });
    const r = await b.call('delete_entry', { book: 'Edge', entry: 'Mr Camel' });
    assert.equal(r.error, true);
    assert.match(r.text, /2 entries are called/);
    assert.equal((await loadWorld(b.dir)).entries.length, 2);
    mkdirSync(join(b.dir, 'models', 'char-pip'), { recursive: true });
    await b.call('save_entries', { book: 'Edge', entries: [{ type: 'character', name: 'Pip' }] });
    assert.equal((await loadWorld(b.dir)).entries.find((e) => e.name === 'Pip')?.id, 'char-pip-2');
  } finally {
    await b.done();
  }
});

test('a picture is judged by its bytes, and a map never removes a file outside the book', async () => {
  const b = await book();
  try {
    await b.call('save_entries', { book: 'Edge', entries: [{ type: 'character', name: 'Ozra' }] });
    const fake = join(b.root, 'fake.png');
    writeFileSync(fake, 'not a picture');
    const r = await b.call('add_image', { book: 'Edge', entry: 'Ozra', source: fake });
    assert.equal(r.error, true);
    assert.match(r.text, /not a PNG, JPEG, WebP or GIF/);
    const ok = await b.call('add_image', { book: 'Edge', entry: 'Ozra', source: `data:image/png;base64,${PNG_B64}` });
    assert.equal(ok.error, false, ok.text);
    const victim = join(b.root, 'victim.png');
    writeFileSync(victim, 'keep me');
    const raw = JSON.parse(readFileSync(join(b.dir, 'world.json'), 'utf8'));
    raw.maps = [{ id: 'evil', name: 'Evil', image: 'maps/../../victim.png' }];
    writeFileSync(join(b.dir, 'world.json'), JSON.stringify(raw));
    await b.call('save_map', { book: 'Edge', map: 'Evil', remove: true });
    assert.ok(existsSync(victim));
  } finally {
    await b.done();
  }
});

test('Codex settings: every way of writing the lore-forge table is replaced, not doubled; comments and CRLF stay', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lore-toml-'));
  try {
    const launch = { command: 'lore', args: ['mcp'], env: {} };
    const forms = [
      "[mcp_servers.'lore-forge']\ncommand = 'old'\n",
      "[mcp_servers]\nlore-forge = { command = 'old' }\n",
      "[mcp_servers]\nlore-forge.command = 'old'\n",
      'mcp_servers.lore-forge.command = "old"\n',
    ];
    for (const [i, text] of forms.entries()) {
      const f = join(root, `c${i}.toml`);
      writeFileSync(f, text);
      assert.ok(tomlConnected(f), text);
      connectToml(f, launch);
      const out = readFileSync(f, 'utf8');
      assert.doesNotMatch(out, /old/, out);
      assert.equal(out.match(/lore-forge/g)?.length, 1, out);
    }
    const f = join(root, 'crlf.toml');
    writeFileSync(f, "[mcp_servers.lore-forge]\r\ncommand = 'old'\r\n\r\n# the next table\r\n[other]\r\nx = 1\r\n");
    connectToml(f, launch);
    const out = readFileSync(f, 'utf8');
    assert.match(out, /# the next table\r\n\[other\]/);
    assert.doesNotMatch(out.replace(/\r\n/g, ''), /\n/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('an export into a folder with a dot in its name goes inside it', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lore-edge-'));
  const dir = join(root, 'dots');
  await createWorld(dir, 'Dots');
  mkdirSync(join(root, 'v1.2'));
  const r = await exportBook(dir, { kind: 'story-book', format: 'epub', output: join(root, 'v1.2') });
  assert.equal(r['file'], join(root, 'v1.2', 'dots-book.epub'));
  assert.ok(existsSync(r['file'] as string));
  const next = await exportBook(dir, { kind: 'story-book', format: 'epub', output: `${join(root, 'v1.3')}/` });
  assert.equal(next['file'], join(root, 'v1.3', 'dots-book.epub'), 'a folder that is not there yet');
  await rm(root, { recursive: true });
});

test('a text editor saving a chapter while edit_chapter works on it: both changes stay', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lf-mcp-clash-'));
  mkdirSync(join(dir, 'story'));
  writeFileSync(join(dir, 'world.json'), JSON.stringify({ schemaVersion: 1, id: 'w', name: 'W', calendar: { eras: [{ id: 'AS', name: 'After', start: 1 }], defaultEra: 'AS' } }));
  const file = join(dir, 'story', '01-one.md');
  const chapter = (body: string): string => `---\ntitle: One\norder: 1\n---\n\n${body}\n`;
  writeFileSync(file, chapter('The well was dry.\n\nShe left.'));
  let runs = 0;
  await withBook(dir, async () => {
    const world = await loadBook(dir);
    // The editor saves right after the book was read, the first time only.
    if (!runs++) writeFileSync(file, chapter('The well was full.\n\nShe left.'));
    const ch = world.story![0]!;
    await saveBookChapter(dir, { ...ch, body: ch.body.replace('She left.', 'She stayed.') });
  });
  assert.equal(runs, 2, 'it started over with the new text');
  const text = readFileSync(file, 'utf8');
  assert.ok(text.includes('The well was full.') && text.includes('She stayed.'), text);
  rmSync(dir, { recursive: true, force: true });
});
