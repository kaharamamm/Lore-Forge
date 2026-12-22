/** A manuscript into the story: a Word file read as Markdown, and the files the import takes. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { decodeText, docxMarkdown, readManuscript } from '../src/main/manuscript.ts';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
// A Turkish Word: the style ids are "KonuBal" and "Balk1", the names stay "Title" and "heading 1". "Bolum" is a style
// of the writer's own, a heading only by its outline level.
const STYLES = `<?xml version="1.0" encoding="UTF-8"?><w:styles ${W}>`
  + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'
  + '<w:style w:type="paragraph" w:styleId="KonuBal"><w:name w:val="Title"/><w:basedOn w:val="Normal"/></w:style>'
  + '<w:style w:type="paragraph" w:styleId="Balk1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>'
  + '<w:style w:type="paragraph" w:customStyle="1" w:styleId="Bolum"><w:name w:val="Bolum"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>'
  + '<w:style w:type="character" w:styleId="Balk1Char"><w:name w:val="Başlık 1 Char"/></w:style>'
  + '</w:styles>';
const para = (inner: string, style?: string): string => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${inner}</w:p>`;
const run = (text: string, props = ''): string => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const DOCUMENT = `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>`
  + para(run('The Salt Roads'), 'KonuBal')
  + para(run('Chapter 1: ') + run('The Gate'), 'Balk1')
  + para(run('Nur was ') + run('very', '<w:b/>') + run(' tired ', '<w:b/>') + run('and ') + run('cold', '<w:i/><w:iCs/>') + run('. Salt &amp; sand&#x2019;s end.'))
  + para('<w:r><w:t>Line one</w:t><w:br/><w:t>line two</w:t></w:r><w:r/><w:r><w:br w:type="page"/></w:r>')
  + '<w:p/>'
  + para(run('Chapter 2'), 'Bolum')
  + para(run('It was ', '<w:b w:val="0"/>') + '<w:del><w:r><w:delText>not </w:delText></w:r></w:del><w:r><w:t>dry</w:t><w:tab/><w:t>and still.</w:t></w:r>')
  + '<w:sectPr/></w:body></w:document>';
const docx = (files: Record<string, string>): Uint8Array => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
const WORD = docx({ '[Content_Types].xml': '<Types/>', 'word/document.xml': DOCUMENT, 'word/styles.xml': STYLES });

test('a Word file as Markdown: the title, headings by style name or outline level, bold and italic, breaks', () => {
  assert.equal(docxMarkdown(WORD), [
    '# The Salt Roads',
    '## Chapter 1: The Gate',
    'Nur was **very tired** and *cold*. Salt & sand’s end.',
    'Line one\nline two',
    '## Chapter 2',
    'It was dry\tand still.',
  ].join('\n\n'));
  assert.throws(() => docxMarkdown(strToU8('not a zip')), /not a Word file/);
  assert.throws(() => docxMarkdown(docx({ 'content.xml': '<x/>' })), /not a Word file/);
});

test('reading a manuscript: Word, Markdown and text become chapters; other files are refused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lore-manuscript-'));
  await writeFile(join(dir, 'salt-roads.docx'), WORD);
  const word = await readManuscript(join(dir, 'salt-roads.docx'));
  assert.equal(word.name, 'salt-roads');
  assert.deepEqual(word.chapters.map((c) => c.title), ['The Gate', 'Chapter 2']);
  assert.equal(word.chapters[0]!.body, 'Nur was **very tired** and *cold*. Salt & sand’s end.\n\nLine one\nline two');
  await writeFile(join(dir, 'notes.md'), '# One\n\nA.\n\n# Two\n\nB.\n');
  assert.deepEqual((await readManuscript(join(dir, 'notes.md'))).chapters, [{ title: 'One', body: 'A.' }, { title: 'Two', body: 'B.' }]);
  await writeFile(join(dir, 'Draft.TXT'), 'Just a story.');
  assert.deepEqual(await readManuscript(join(dir, 'Draft.TXT')), { name: 'Draft', chapters: [{ title: 'Draft', body: 'Just a story.' }] });
  await writeFile(join(dir, 'book.pdf'), '%PDF');
  await assert.rejects(readManuscript(join(dir, 'book.pdf')), /imports Word/);
  await writeFile(join(dir, 'fake.docx'), 'plain text');
  await assert.rejects(readManuscript(join(dir, 'fake.docx')), /not a Word file/);
});

test('a text file is read however it was saved: UTF-8, UTF-16 or the older Windows way', () => {
  const words = 'Bölüm 1\r\n\r\nAyşe ışığı gördü; “güneş” çok sıcaktı… İğne, Şule.';
  const utf16 = Buffer.from(words, 'utf16le');
  const bytes: Record<string, number> = { 'ş': 0xfe, 'ı': 0xfd, 'ğ': 0xf0, 'İ': 0xdd, 'Ş': 0xde, '“': 0x93, '”': 0x94, '…': 0x85 };
  const windows = Buffer.from([...words].map((c) => bytes[c] ?? c.charCodeAt(0)));
  assert.equal(decodeText(Buffer.from(words)), words);
  assert.equal(decodeText(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(words)])), words, 'UTF-8 with its mark');
  assert.equal(decodeText(Buffer.concat([Buffer.from([0xff, 0xfe]), utf16])), words);
  assert.equal(decodeText(Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(utf16).swap16()])), words, 'the other byte order');
  assert.equal(decodeText(utf16), words, 'UTF-16 without its mark');
  assert.equal(decodeText(Buffer.from('Işığı', 'utf16le')), 'Işığı', 'and with hardly a plain letter');
  assert.equal(decodeText(windows), words);
  assert.equal(decodeText(Buffer.from([0x63, 0x61, 0x66, 0xe9])), 'café');
  assert.equal(decodeText(Buffer.from([0xdc, 0xe7, 0x20, 0xfd, 0xfe, 0xfd, 0x6b, 0x2e])), 'Üç ışık.');
  assert.equal(decodeText(Buffer.from([0xdc, 0xe7, 0x20, 0xfd, 0xfe, 0xfd, 0x6b, 0x2e, 0x20, 0x52, 0x65, 0x6e, 0xe9, 0x2e])), 'Üç ışık. René.');
  assert.equal(decodeText(Buffer.alloc(0)), '');
  // One damaged byte in a UTF-8 file does not turn every other letter wrong.
  assert.match(decodeText(Buffer.concat([Buffer.from(words), Buffer.from([0xff])])), /Ayşe ışığı gördü/);
  // Russian saved the older way: refused, not taken in as "Ïðèâåò".
  assert.throws(() => decodeText(Buffer.from([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2, 0x2c, 0x20, 0xec, 0xe8, 0xf0])), /UTF-8/);
});

test('Word: moved text and text boxes come in once, and a non-breaking hyphen stays', () => {
  const body = (xml: string) => docxMarkdown(docx({ 'word/document.xml': `<w:document ${W}><w:body>${xml}</w:body></w:document>` }));
  assert.equal(body(para('<w:r><w:t>well</w:t><w:noBreakHyphen/><w:t>known</w:t></w:r>')), 'well-known');
  assert.equal(body(
    para(`<w:moveFrom w:id="1">${run('Moved line')}</w:moveFrom>`) + para(run('Middle.')) + para(`<w:moveTo w:id="2">${run('Moved line')}</w:moveTo>`),
  ), 'Middle.\n\nMoved line');
  const box = `<w:txbxContent>${para(run('In the box'))}${para(run('Second line'))}</w:txbxContent>`;
  assert.equal(body(para(
    run('Before. ') + `<w:r><mc:AlternateContent><mc:Choice Requires="wps">${box}</mc:Choice><mc:Fallback><w:pict>${box}</w:pict></mc:Fallback></mc:AlternateContent></w:r>` + run('After.'),
  ) + para(run('Next.'))), 'Before. After.\n\nIn the box\n\nSecond line\n\nNext.');
  // Two boxes on one paragraph keep their order; one inside another comes after its line.
  const small = (inner: string) => `<w:r><w:pict><w:txbxContent>${inner}</w:txbxContent></w:pict></w:r>`;
  assert.equal(body(para(small(para(run('One'))) + small(para(run('Two'))) + run('Host.'))), 'Host.\n\nOne\n\nTwo');
  assert.equal(body(para(small(para(run('Outer') + small(para(run('Inner'))))) + run('Host.'))), 'Host.\n\nOuter\n\nInner');
  // Words only the copy for old programs has are kept.
  assert.equal(body(para(`<w:r><mc:AlternateContent><mc:Choice Requires="wps"><a:t>Caption</a:t></mc:Choice><mc:Fallback><w:pict><w:txbxContent>${para(run('Caption'))}</w:txbxContent></w:pict></mc:Fallback></mc:AlternateContent></w:r>` + run('Host.')) + para(run('After.'))), 'Host.\n\nCaption\n\nAfter.');
  // An empty copy for old programs does not swallow what follows it.
  assert.equal(body(para('<w:r><mc:AlternateContent><mc:Fallback/></mc:AlternateContent></w:r>' + run('A.')) + para(run('B.')) + para(`<w:r><mc:AlternateContent><mc:Fallback>${run('x')}</mc:Fallback></mc:AlternateContent></w:r>` + run('C.'))), 'A.\n\nB.\n\nxC.');
});
