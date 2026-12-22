/** Export edge cases found in the December 2026 bug hunt: each test is one fault that is now fixed. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { textLanguage, toMarkdown, type Doc } from '@lore-forge/core';
import { hyphenate, printable, renderDocx, renderEpub, writePublication } from '@lore-forge/pdf';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const book = (blocks: Doc['blocks'], extra: Partial<Doc> = {}): Doc => ({ kind: 'book', title: 'T', cover: { title: 'T', subtitle: '', lines: [] }, blocks, ...extra });
const shy = (s: string) => s.replace(/\u00ad/g, '-');

test('the book\'s language is read from its text', () => {
  assert.equal(textLanguage('Bir varmış bir yokmuş, evvel zaman içinde kalbur saman içinde.'), 'tr');
  assert.equal(textLanguage('Once upon a time there was a camel who liked tea.'), 'en');
  // The names in an English story do not make it Turkish, however often they come.
  assert.equal(textLanguage('Ayşe opened the door. "Işık," said Ayşe, and Ayşe waited for Doğan at the gate. '.repeat(20)), 'en');
  assert.equal(textLanguage('Kapıyı açtı, ışığa baktı ve sustu.'), 'tr');
  assert.equal(textLanguage('Ayşe Işık'), 'en', 'a name alone says nothing');
  assert.equal(textLanguage('Ayşe ran. Ayşe hid. Ayşe waited.'), 'en', 'nor one name three times');
  assert.equal(textLanguage(''), 'en');
});

test('Turkish words are hyphenated with Turkish patterns', () => {
  assert.equal(shy(hyphenate('öğretmenlerimizin', 'tr')), 'öğ-ret-men-le-ri-mi-zin');
  assert.notEqual(shy(hyphenate('öğretmenlerimizin', 'en')), 'öğ-ret-men-le-ri-mi-zin');
});

test('control characters (from text pasted out of Word) never reach the PDF or the e-book', async () => {
  assert.equal(printable('a\u000bb\u000cc\u0001d\n', () => true), 'abcd\n');
  const r = await renderEpub(book([{ kind: 'heading', level: 1, text: 'One', toc: true, newPage: true, opener: true }, { kind: 'para', text: 'A control\u000b char\u000c here\u0001.' }]), '.');
  const files = unzipSync(r.bytes);
  for (const [name, data] of Object.entries(files)) if (name.endsWith('.xhtml')) assert.doesNotMatch(strFromU8(data), /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/, name);
});

test('the e-book and Word file carry the book\'s language and author', async () => {
  const doc = book([{ kind: 'para', text: 'Merhaba.' }], { lang: 'tr', author: 'Ayşe Işık' });
  const epub = unzipSync((await renderEpub(doc, '.', { lang: 'en' })).bytes);
  const opf = strFromU8(epub['OEBPS/content.opf']!);
  assert.match(opf, /<dc:language>tr<\/dc:language>/);
  assert.match(opf, /<dc:creator>Ayşe Işık<\/dc:creator>/);
  const docx = unzipSync(new Uint8Array(await renderDocx(doc, '.')));
  assert.match(strFromU8(docx['docProps/core.xml']!), /<dc:creator>Ayşe Işık<\/dc:creator>/);
  assert.match(strFromU8(docx['word/styles.xml']!), /w:lang w:val="tr-TR"/);
});

test('Markdown picture links keep "#", "?" and brackets in file names', () => {
  const md = toMarkdown(book([{ kind: 'image', file: 'images/a b/#x (1).png', caption: 'C', details: [] }]));
  assert.match(md, /!\[C\]\(images\/a%20b\/%23x%20%281%29\.png\)/);
});

test('bold italic text reaches the e-book and the Word file as both', async () => {
  const doc = book([{ kind: 'heading', level: 1, text: 'One', toc: true, newPage: true, opener: true }, { kind: 'para', text: 'He would ***never*** go.' }]);
  const epub = Object.entries(unzipSync((await renderEpub(doc, '.')).bytes)).filter(([n]) => n.endsWith('.xhtml')).map(([, d]) => strFromU8(d)).join('');
  assert.match(epub, /<strong><em>never<\/em><\/strong>/);
  const word = strFromU8(unzipSync(await renderDocx(doc, '.'))['word/document.xml']!);
  assert.match(word, /<w:rPr>(?=(?:(?!<\/w:rPr>).)*<w:b\/>)(?=(?:(?!<\/w:rPr>).)*<w:i\/>)(?:(?!<\/w:rPr>).)*<\/w:rPr><w:t[^>]*>never</);
});

test('the PDF\'s Markdown copy never replaces a file of the user\'s own', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lore-copy-'));
  const doc = book([{ kind: 'para', text: 'Text.' }]);
  await writeFile(join(dir, 'novel.md'), 'My manuscript');
  const first = await writePublication(doc, dir, join(dir, 'novel.pdf'));
  assert.equal(first.md, join(dir, 'novel 2.md'));
  assert.equal(await readFile(join(dir, 'novel.md'), 'utf8'), 'My manuscript');
  await writeFile(join(dir, 'notes.md'), '<!-- Lore-Forge project notes -->\nMine');
  assert.equal((await writePublication(doc, dir, join(dir, 'notes.pdf'))).md, join(dir, 'notes 2.md'), 'a comment of the user\'s own');
  // Saved again: Lore-Forge's own copy is written over, no third file.
  assert.equal((await writePublication(doc, dir, join(dir, 'novel.pdf'))).md, first.md);
});
