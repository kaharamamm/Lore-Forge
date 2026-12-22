/** Quotes (`>`) and numbered lists in a book's text, and what must stay prose. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyBlocks, bookSite, CORE_TR, localizeDoc, markDropCaps, parseWorld, sentences, storyBook, toMarkdown, worldCodex, WorldIndex, type Block } from '@lore-forge/core';

const manifest = JSON.stringify({ schemaVersion: 1, id: 'w', name: 'W', calendar: { eras: [{ id: 'AS', name: 'After', start: 1 }], defaultEra: 'AS' } });
const ix = new WorldIndex(parseWorld([{ path: 'world.json', content: manifest }]));
const blocks = (body: string): Block[] => bodyBlocks(body, ix);
const para = (text: string): Block => ({ kind: 'para', text });

test('lines starting with > are a quote; quoted paragraphs in a row are one', () => {
  const two: Block[] = [{ kind: 'quote', paras: ['Never trust a dry well.\n*An old saying*', 'It waits.'] }];
  assert.deepEqual(blocks('> Never trust a dry well.\n> *An old saying*\n>\n> It waits.'), two);
  assert.deepEqual(blocks('>Never trust a dry well.\n>*An old saying*\n\n> It waits.'), two);
  assert.deepEqual(blocks('She read:\n> Come home.\nThen she left.'), [para('She read:'), { kind: 'quote', paras: ['Come home.'] }, para('Then she left.')]);
  assert.deepEqual(blocks('>'), [para('>')]);
  assert.deepEqual(blocks('5 > 3, he said.'), [para('5 > 3, he said.')]);
});

test('numbers in a row are a numbered list, with or without empty lines between, from any number', () => {
  assert.deepEqual(blocks('1. Rope\n2. Lamp\n3. Water'), [{ kind: 'list', items: ['Rope', 'Lamp', 'Water'], start: 1 }]);
  assert.deepEqual(blocks('4) Rope\n\n5) Lamp'), [{ kind: 'list', items: ['Rope', 'Lamp'], start: 4 }]);
  assert.deepEqual(blocks('She packed:\n1. Rope\n2. Lamp'), [para('She packed:'), { kind: 'list', items: ['Rope', 'Lamp'], start: 1 }]);
  assert.deepEqual(blocks('- Rope\n- Lamp'), [{ kind: 'list', items: ['Rope', 'Lamp'] }]);
});

test('a number at the start of a sentence is prose, and nothing typed is lost', () => {
  for (const text of ['1920. The war ended.', '1. Dünya Savaşı bitti.', 'He counted.\n3. That was all.\n4. No, wait.', '1. One\n3. Three', '3.5 litres\n4.5 litres', '1.']) {
    assert.deepEqual(blocks(text), [para(text)], text);
  }
  assert.deepEqual(blocks('1. Gün\n\nIt rained.\n\n2. Gün\n\nIt stopped.').map((b) => b.kind), ['para', 'para', 'para', 'para'], 'headings a writer numbers by hand');
});

test('a quote opening a chapter leaves the big initial to the paragraph after it', () => {
  const b = markDropCaps([{ kind: 'heading', level: 1, text: 'One', opener: true }, ...blocks('> Sand forgets.\n\nThe well was dry.')]);
  assert.deepEqual(b.map((x) => (x.kind === 'para' ? !!x.dropCap : x.kind)), ['heading', 'quote', true]);
});

test('Markdown and the website carry them as real quotes and numbered lists', () => {
  const world = parseWorld([{ path: 'world.json', content: manifest }, { path: 'story/01-a.md', content: '---\ntitle: One\norder: 1\n---\n\n> Sand *forgets*.\n> Wells do not.\n>\n> Ever.\n\n3. Rope\n4. A <lamp>\n' }]);
  const story = storyBook(world);
  const md = toMarkdown(story);
  assert.match(md, /\n> Sand \*forgets\*\. {2}\n> Wells do not\.\n>\n> Ever\.\n\n3\. Rope\n4\. A <lamp>\n/);
  const labels = new Proxy({}, { get: () => 'x' }) as Parameters<typeof bookSite>[3]['labels'];
  const html = bookSite(world, worldCodex(world), story, { lang: 'en', labels }).pages.map((p) => p.html).join('');
  assert.ok(html.includes('<blockquote><p>Sand <em>forgets</em>.<br>Wells do not.</p><p>Ever.</p></blockquote>'));
  assert.ok(html.includes('<ol start="3"><li>Rope</li><li>A &lt;lamp&gt;</li></ol>'));
});

test('the sentences of a quote are found without its marks, at their places in the text', () => {
  const text = 'She read:\n> Come home. Now.\n>\n>> Please.';
  const all = sentences(text);
  assert.deepEqual(all.map((s) => s.text), ['She read:', 'Come home.', 'Now.', 'Please.']);
  for (const s of all) assert.equal(text.slice(s.start, s.start + s.text.length), s.text);
});

test('a year never starts a list, and the app does not translate a quote or a numbered list', () => {
  assert.deepEqual(blocks('1914. The war began.\n\n1915. It went on.').map((b) => b.kind), ['para', 'para']);
  const world = parseWorld([{ path: 'world.json', content: manifest }, { path: 'story/01-a.md', content: '---\ntitle: One\norder: 1\n---\n\n> Characters\n\n1. Characters\n2. Places\n' }]);
  const md = toMarkdown(localizeDoc(storyBook(world), CORE_TR));
  assert.match(md, /> Characters\n\n1\. Characters\n2\. Places/);
});
