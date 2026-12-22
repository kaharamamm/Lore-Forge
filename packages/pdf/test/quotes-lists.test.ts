/** Quotes and numbered lists in the e-book, Word and PDF exports. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { parseWorld, storyBook } from '@lore-forge/core';
import { renderDocx, renderEpub, renderPdf } from '@lore-forge/pdf';

const manifest = JSON.stringify({ schemaVersion: 1, id: 'w', name: 'W', calendar: { eras: [{ id: 'AS', name: 'After', start: 1 }], defaultEra: 'AS' } });
const book = (body: string) => storyBook(parseWorld([{ path: 'world.json', content: manifest }, { path: 'story/01-a.md', content: `---\ntitle: One\norder: 1\n---\n\n${body}\n` }]), { appendix: false });
const marked = book('> Sand forgets.\n>\n> Wells do not.\n\nShe packed.\n\n9. Rope\n10. Lamp');

test('the e-book has a quote and a list counted from its number', async () => {
  const files = unzipSync((await renderEpub(marked, '.')).bytes);
  const all = Object.entries(files).filter(([n]) => n.endsWith('.xhtml')).map(([, d]) => strFromU8(d)).join('');
  assert.ok(all.includes('<blockquote><p>Sand forgets.</p><p>Wells do not.</p></blockquote>'));
  assert.ok(all.includes('<ol start="9"><li>Rope</li><li>Lamp</li></ol>'));
});

test('Word sets the quote in from both sides and hangs the numbers', async () => {
  const xml = strFromU8(unzipSync(new Uint8Array(await renderDocx(marked, '.', {})))['word/document.xml']!);
  const at = (text: string) => { const end = xml.indexOf(text); assert.ok(end > 0, text); return xml.slice(xml.lastIndexOf('<w:p>', end), end); };
  assert.match(at('Sand forgets.'), /<w:ind [^>]*w:left="480"/);
  assert.match(at('Sand forgets.'), /<w:ind [^>]*w:right="480"/);
  assert.match(at('Lamp'), /w:hanging="480"/);
  assert.match(at('Lamp'), /10\.<\/w:t>|10\.\t/);
  assert.ok(!xml.includes('&gt; '));
});

test('a long quote and a long list run over pages in the PDF', async () => {
  const long = Array.from({ length: 60 }, (_, i) => `${i + 1}. Thing number ${i + 1} that she had to carry over the dunes before the wind came back.`).join('\n');
  const quote = Array.from({ length: 30 }, () => '> Sand forgets everything that is written in it, and the wind reads what is left aloud to nobody in particular.').join('\n>\n');
  const short = await renderPdf(marked, { worldDir: '.' });
  const r = await renderPdf(book(`${quote}\n\n${long}`), { worldDir: '.' });
  assert.ok(r.pages > short.pages + 2);
});
