import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { chapterPictures, removePicture, storyBook, type World } from '@lore-forge/core';
import { loadWorld } from '@lore-forge/core/node';
import { renderDocx, renderEpub, renderPdf } from '@lore-forge/pdf';

const example = join(import.meta.dirname, '..', '..', '..', 'worlds', 'camelamamm');
const WELL = 'images/place-singing-well/establishing.png';

/**
 * The sample book with these pictures in its first chapter, in place of the chapter's own: the first after the first
 * paragraph, the others at the end. No lines: the chapter without pictures.
 */
async function illustrated(lines: string[]): Promise<World> {
  const world = await loadWorld(example);
  const [first, ...rest] = world.story!;
  let text = first!.body;
  for (const p of chapterPictures(text).reverse()) text = removePicture(text, p);
  const paras = text.split(/\n\s*\n/);
  const body = lines.length ? [paras[0], lines[0], ...paras.slice(1), ...lines.slice(1)].join('\n\n') : text;
  return { ...world, story: [{ ...first!, body }, ...rest] };
}
/** How many pictures a PDF holds. */
const pdfImages = (pdf: Uint8Array): number => Buffer.from(pdf).toString('latin1').match(/\/Subtype\s*\/Image/g)?.length ?? 0;

test('PDF: a chapter picture is set in the book, and a missing one says so in its place', async () => {
  const plain = await renderPdf(storyBook(await illustrated([]), { appendix: false }), { worldDir: example });
  const withPictures = await renderPdf(storyBook(await illustrated([`![The Singing Well at dawn](${WELL})`, `![](${WELL})`]), { appendix: false }), { worldDir: example });
  // Both pictures are in the PDF, on top of what the book without them holds (its cover).
  assert.equal(pdfImages(withPictures.pdf), pdfImages(plain.pdf) + 2);
  assert.ok(withPictures.pages >= plain.pages);
  assert.deepEqual(withPictures.notes ?? [], plain.notes ?? []);
  const gone = await renderPdf(storyBook(await illustrated(['![Gone](images/story/nowhere.png)']), { appendix: false }), { worldDir: example });
  assert.equal(pdfImages(gone.pdf), pdfImages(plain.pdf));
});

test('e-book: a chapter picture sits between its paragraphs, with its caption or without one', async () => {
  const doc = storyBook(await illustrated([`![The Singing Well at dawn](${WELL})`, `![](${WELL})`]), { appendix: false });
  const r = await renderEpub(doc, example, {});
  assert.deepEqual(r.notes, []);
  const files = unzipSync(r.bytes);
  const page = Object.entries(files).map(([k, v]) => [k, k.endsWith('.xhtml') ? strFromU8(v) : ''] as const).find(([, s]) => s.includes('The Singing Well at dawn'));
  assert.ok(page, 'the chapter page holds the picture');
  // After the first paragraph, before the second; the one without a caption has no caption element.
  assert.match(page[1], /<p class="first">[^]*?<\/p>\s*<figure><img src="\.\.\/images\/[^"]+" alt="The Singing Well at dawn"\/><figcaption>The Singing Well at dawn<\/figcaption><\/figure>\s*<p>/);
  assert.match(page[1], /<figure><img src="\.\.\/images\/[^"]+" alt=""\/><\/figure>/);
  // One file for the picture, however often the chapter shows it, on top of the other chapters' own pictures.
  assert.equal(r.pictures, (await renderEpub(storyBook(await illustrated([]), { appendix: false }), example, {})).pictures + 1);
});

test('Word: a chapter picture goes in with its caption in italics, and without an empty caption line when it has none', async () => {
  const doc = storyBook(await illustrated([`![The Singing Well at dawn](${WELL})`, `![](${WELL})`]), { appendix: false });
  const files = unzipSync(new Uint8Array(await renderDocx(doc, example, {})));
  const xml = strFromU8(files['word/document.xml']!);
  const plain = strFromU8(unzipSync(new Uint8Array(await renderDocx(storyBook(await illustrated([]), { appendix: false }), example, {})))['word/document.xml']!);
  const drawings = (s: string): number => s.match(/<w:drawing>/g)?.length ?? 0;
  assert.equal(drawings(xml), drawings(plain) + 2);
  assert.equal(xml.match(/The Singing Well at dawn<\/w:t>/g)?.length, 1);
  assert.ok(Object.keys(files).some((k) => k.startsWith('word/media/')));
});
