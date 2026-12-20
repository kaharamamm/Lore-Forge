/** Edge cases found in the December 2026 bug hunt: each test is one fault that is now fixed. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bodyBlocks, CORE_TR, dateOf, familyTree, formatDate, idKey, localizeDoc, newEntryId, parseDate, parseWorld, picturePrompt, recordMessages,
  splitFrontMatter, splitManuscript, storyBook, toMarkdown, worldCodex, WorldIndex,
} from '@lore-forge/core';

const cal = { eras: [{ id: 'AS', name: 'After', start: 1 }], defaultEra: 'AS' };
const fm = (o: string, body = '') => `---\n${o}\n---\n${body}`;
function world(files: Record<string, string>, manifest: Record<string, unknown> = {}) {
  const m = { schemaVersion: 1, id: 'w', name: 'W', calendar: cal, ...manifest };
  return parseWorld([{ path: 'world.json', content: JSON.stringify(m) }, ...Object.entries(files).map(([path, content]) => ({ path, content }))]);
}

test('a month in year 50 is written 03.0050, which reads back as the same date', () => {
  const d = dateOf('03.0050', cal)!;
  assert.equal(formatDate(d, cal), '03.0050');
  const again = parseDate(formatDate(d, cal), cal);
  assert.equal(again.kind === 'date' && again.date.year, 50);
  assert.equal(formatDate(dateOf('1920', cal)!, cal), '1920');
  assert.equal(formatDate(dateOf('12.03.0050', cal)!, cal), '12.03.50');
});

test('an empty front-matter block ("---" right after "---") is closed, not an error', () => {
  assert.deepEqual(splitFrontMatter('---\n---\nOnce upon a time.'), { data: {}, body: 'Once upon a time.' });
});

test('a scene break line is a break, not a bullet list, in every export', () => {
  const ix = new WorldIndex(world({}));
  for (const mark of ['* * *', '***', '- - -', '~~~', '###']) {
    assert.deepEqual(bodyBlocks(`He left.\n\n${mark}\n\nMorning came.`, ix).map((b) => b.kind), ['para', 'break', 'para'], mark);
  }
  assert.equal(bodyBlocks('- a\n- b', ix)[0]!.kind, 'list');
  const w = world({ 'story/01-a.md': fm('title: A\norder: 1', 'He left.\n\n* * *\n\nMorning came.') });
  assert.match(toMarkdown(storyBook(w)), /He left\.\n\n\* \* \*\n\nMorning came\./);
});

test('half-filled rows (an empty id, actor or target) stay out of prompts and the codex', () => {
  const w = world({
    'characters/a.md': fm('id: char-a\ntype: character\nname: Ayla\nrelations:\n  - type: friend-of\n    target: ""'),
    'events/e.md': fm('id: evt-e\ntype: event\nname: The Feast\ndate: "12"\nparticipants:\n  - id: char-a\n  - id: ""\nactions:\n  - actor: ""\n    verb: toasted\n    target: char-a'),
  });
  const ix = new WorldIndex(w);
  const prompt = picturePrompt(w.entries.find((e) => e.id === 'evt-e')!, ix, 'scene');
  assert.match(prompt, /Shows: Ayla\./);
  const md = toMarkdown(worldCodex(w));
  assert.doesNotMatch(md, /\(missing\)|Ayla, $|\*\* {2}toasted/m);
});

test('family tree: "Spouse-of" and "SIBLING-OF" count, as the rules read them', () => {
  const w = world({
    'characters/a.md': fm('id: char-a\ntype: character\nname: A\nrelations:\n  - type: Spouse-of\n    target: char-b\n  - type: SIBLING-OF\n    target: char-d'),
    'characters/b.md': fm('id: char-b\ntype: character\nname: B'),
    'characters/d.md': fm('id: char-d\ntype: character\nname: D'),
  });
  const kinds = familyTree(w, 'char-a').edges.map((e) => e.kind).sort();
  assert.deepEqual(kinds, ['sibling', 'spouse']);
});

test('a new id never lands in the file of an id that differs only in case or punctuation', () => {
  assert.equal(idKey('Char-A'), idKey('char-a'));
  assert.equal(idKey('char-a.b'), idKey('char-a-b'));
  assert.notEqual(newEntryId('character', 'A', new Set(['Char-A'])), 'char-a');
  assert.equal(newEntryId('character', 'A', new Set(['Char-A'])), 'char-a-2');
});

test('Turkish exports keep the book\'s own names, even when they match an app word', () => {
  recordMessages(true);
  try {
    const w = world({
      'characters/a.md': fm('id: char-a\ntype: character\nname: Profile'),
      'story/01-a.md': fm('title: Timeline\norder: 1', 'It began.'),
    }, { name: 'Calendar' });
    worldCodex(w);
    const book = localizeDoc(storyBook(w), CORE_TR);
    assert.equal(book.cover.title, 'Calendar');
    const heading = book.blocks.find((b) => b.kind === 'heading' && b.level === 1 && b.text.includes('Timeline'));
    assert.ok(heading, 'the chapter keeps its title');
  } finally {
    recordMessages(false);
  }
});

test('manuscript import: underlined headings, a "#" title over Chapter lines, and words that only look like Roman numerals', () => {
  assert.deepEqual(splitManuscript('Chapter One\n===========\n\nText.\n\nChapter Two\n===========\n\nMore.', 'Book').map((c) => c.body), ['Text.', 'More.']);
  assert.deepEqual(splitManuscript('Intro\n\n---\n\nAfter the break.', 'Book'), [{ title: 'Book', body: 'Intro\n\n---\n\nAfter the break.' }]);
  assert.deepEqual(splitManuscript('# My Book\n\nChapter 1\n\nText one.\n\nChapter 2\n\nText two.', 'Book'), [
    { title: 'Chapter 1', body: 'Text one.' },
    { title: 'Chapter 2', body: 'Text two.' },
  ]);
  assert.equal(splitManuscript('It rained.\n\nChapter did not end\n\nmore', 'Book').length, 1);
  assert.deepEqual(splitManuscript('Chapter IV\n\nThe Well\n\nText.\n\nCHAPTER XII: End\n\nMore.', 'B').map((c) => c.title), ['The Well', 'End']);
});
