/**
 * A manuscript brought into a book's story: Markdown and plain text as they are, a Word file (.docx) turned into
 * Markdown first. In Word, the chapter headings are the paragraphs in a heading style (found by the style's own name,
 * "heading 1", which stays English in every language of Word, or by its outline level); bold and italic stay, and each
 * paragraph is one. Core splits the text into chapters (splitManuscript).
 */
import { isUtf8 } from 'node:buffer';
import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { splitManuscript, type ImportedChapter } from '@lore-forge/core';
import { t } from '../shared/i18n.ts';

/** The kinds of file a manuscript can be. */
export const MANUSCRIPT_EXTS = ['docx', 'md', 'markdown', 'txt'] as const;
/** The largest manuscript taken in, against a wrong file picked by mistake. */
const MAX_BYTES = 50 * 1024 * 1024;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = (s: string): string => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e] ?? m)));

/** Word's paragraph styles that make a heading, by style id: 0 for the title style, else the heading level. */
function headingStyles(stylesXml: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of stylesXml.matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
    if (!/w:type="paragraph"/.test(m[1]!)) continue;
    const id = /w:styleId="([^"]+)"/.exec(m[1]!)?.[1];
    const name = /<w:name w:val="([^"]+)"/.exec(m[2]!)?.[1]?.toLowerCase();
    const outline = /<w:outlineLvl w:val="(\d+)"/.exec(m[2]!)?.[1];
    if (!id) continue;
    if (name === 'title') out.set(id, 0);
    else if (name && /^heading [1-6]$/.test(name)) out.set(id, Number(name.slice(-1)));
    else if (outline !== undefined && Number(outline) < 6) out.set(id, Number(outline) + 1);
  }
  return out;
}

/** One run of text with its emphasis. */
interface Piece { text: string; bold: boolean; italic: boolean }

/** Pieces as Markdown: neighbours with the same emphasis joined, and spaces kept outside the marks. */
function markdown(pieces: Piece[]): string {
  const joined: Piece[] = [];
  for (const p of pieces) {
    const last = joined[joined.length - 1];
    if (last && last.bold === p.bold && last.italic === p.italic) last.text += p.text;
    else joined.push({ ...p });
  }
  return joined.map((p) => {
    const mark = p.bold && p.italic ? '***' : p.bold ? '**' : p.italic ? '*' : '';
    if (!mark || !p.text.trim()) return p.text;
    const lead = /^\s*/.exec(p.text)![0];
    const tail = /\s*$/.exec(p.text)![0];
    return `${lead}${mark}${p.text.trim()}${mark}${tail}`;
  }).join('');
}

/**
 * Text boxes, taken out of the paragraph they hang on and put after it as paragraphs of their own (from the last to
 * the first, so several on one paragraph keep their order and one inside another comes out first). Word keeps each box
 * twice, the second time for old programs (mc:Fallback), and text that was moved with Track Changes on in both places
 * (w:moveFrom is where it was): the second copies go.
 */
function plainParagraphs(xml: string): string {
  let doc = xml;
  // One of the two copies: the one for today's Word, or the old one when only that has its words. Innermost first.
  for (let was = ''; was !== doc;) {
    was = doc;
    doc = doc.replace(/<mc:AlternateContent\b[^>]*>((?:(?!<mc:AlternateContent\b)[\s\S])*?)<\/mc:AlternateContent>/g, (_all, inner: string) => {
      const copies = [...inner.matchAll(/<mc:(Choice|Fallback)\b[^>]*?(?:\/>|>([\s\S]*?)<\/mc:\1>)/g)].map((m) => m[2] ?? '');
      return copies.find((c) => /<w:t[ >]/.test(c)) ?? '';
    });
  }
  doc = doc.replace(/<w:moveFrom\b[^>]*?(?:\/>|>[\s\S]*?<\/w:moveFrom>)/g, '');
  const CLOSE = '</w:txbxContent>';
  for (let start = doc.lastIndexOf('<w:txbxContent>'); start >= 0; start = doc.lastIndexOf('<w:txbxContent>')) {
    const end = doc.indexOf(CLOSE, start);
    if (end < 0) break;
    const box = doc.slice(doc.indexOf('>', start) + 1, end);
    const rest = doc.slice(end + CLOSE.length);
    const host = rest.indexOf('</w:p>');
    const at = host < 0 ? 0 : host + '</w:p>'.length;
    doc = doc.slice(0, start) + rest.slice(0, at) + box + rest.slice(at);
  }
  return doc;
}

/** A Word file's text as Markdown: the title style as "#", headings one level below it ("##", "###"...), paragraphs apart. */
export function docxMarkdown(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => f.name === 'word/document.xml' || f.name === 'word/styles.xml' });
  } catch {
    throw new Error(t('This is not a Word file (.docx), or it is damaged.'));
  }
  const doc = files['word/document.xml'];
  if (!doc) throw new Error(t('This is not a Word file (.docx), or it is damaged.'));
  const styles = headingStyles(files['word/styles.xml'] ? strFromU8(files['word/styles.xml']) : '');
  const out: string[] = [];
  for (const p of plainParagraphs(strFromU8(doc)).matchAll(/<w:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/w:p>)/g)) {
    const inner = p[1] ?? '';
    const style = /<w:pStyle w:val="([^"]+)"/.exec(inner)?.[1];
    const outline = /<w:pPr>[\s\S]*?<w:outlineLvl w:val="(\d+)"[\s\S]*?<\/w:pPr>/.exec(inner)?.[1];
    const level = style !== undefined && styles.has(style) ? styles.get(style)! : outline !== undefined && Number(outline) < 6 ? Number(outline) + 1 : undefined;
    const pieces: Piece[] = [];
    for (const r of inner.matchAll(/<w:r\b[^>]*?(?:\/>|>([\s\S]*?)<\/w:r>)/g)) {
      const run = r[1] ?? '';
      const props = /<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(run)?.[1] ?? '';
      const on = (tag: string): boolean => new RegExp(`<w:${tag}(?:\\s+w:val="(?:true|1|on)")?\\s*/>`).test(props);
      let text = '';
      for (const piece of run.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:t\s*\/>|<w:tab\s*\/>|<w:noBreakHyphen\s*\/>|<w:(?:br|cr)\b[^>]*\/>/g)) {
        if (piece[1] !== undefined) text += unxml(piece[1]);
        else if (piece[0].startsWith('<w:tab')) text += '\t';
        else if (piece[0].startsWith('<w:noBreakHyphen')) text += '-';
        else if (!/w:type="page"/.test(piece[0]) && !piece[0].startsWith('<w:t')) text += '\n';
      }
      if (text) pieces.push({ text, bold: on('b'), italic: on('i') });
    }
    const text = level !== undefined ? pieces.map((x) => x.text).join('').replace(/\s+/g, ' ').trim() : markdown(pieces).trim();
    if (!text) continue;
    out.push(level !== undefined ? `${'#'.repeat(Math.min(level + 1, 6))} ${text}` : text);
  }
  return out.join('\n\n');
}

/** Windows' Turkish code page (1254) where it differs from Latin-1; it reads Western European files as well. */
const WINDOWS_1254: Record<number, string> = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž',
  0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ',
  0xd0: 'Ğ', 0xdd: 'İ', 0xde: 'Ş', 0xf0: 'ğ', 0xfd: 'ı', 0xfe: 'ş',
};

/** Ç Ğ İ Ö Ş Ü Â Î Û and their small letters in it. */
const TURKISH_1254 = [0xc7, 0xd0, 0xdd, 0xd6, 0xde, 0xdc, 0xc2, 0xce, 0xdb, 0xe7, 0xf0, 0xfd, 0xf6, 0xfe, 0xfc, 0xe2, 0xee, 0xfb];

/**
 * A text file's words, however it was saved: UTF-8, UTF-16 (Notepad's "Unicode") or the older Windows way (Turkish and
 * Western European). A file in another alphabet saved the older way is refused, rather than taken in as wrong letters.
 */
export function decodeText(data: Buffer): string {
  const utf16 = (b: Buffer, big: boolean): string => {
    const even = Buffer.from(b.subarray(0, b.length - (b.length % 2)));
    return (big ? even.swap16() : even).toString('utf16le');
  };
  if (data[0] === 0xff && data[1] === 0xfe) return utf16(data.subarray(2), false);
  if (data[0] === 0xfe && data[1] === 0xff) return utf16(data.subarray(2), true);
  if (data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) return data.subarray(3).toString('utf8');
  // UTF-16 without its mark: every other byte is 0 to 8 (Latin, Turkish, Greek, Cyrillic, Arabic), which no other text has.
  const low = [0, 0];
  const look = data.subarray(0, 4000);
  look.forEach((b, i) => { if (b <= 8) low[i % 2]!++; });
  if (low[0]! + low[1]! > look.length / 5) return utf16(data, low[0]! > low[1]!);
  const text = data.toString('utf8');
  if (isUtf8(data)) return text;
  // A UTF-8 file with a few damaged bytes still reads best as UTF-8.
  const damaged = text.match(/�/g)?.length ?? 0;
  if ((text.match(/[^\x00-\x7f�]/g)?.length ?? 0) > damaged) return text;
  let plain = 0;
  let high = 0;
  let turkish = 0;
  for (const b of data) {
    if ((b | 0x20) >= 0x61 && (b | 0x20) <= 0x7a) plain++;
    else if (b >= 0xc0) {
      high++;
      if (TURKISH_1254.includes(b)) turkish++;
    }
  }
  // Mostly letters above ASCII: another alphabet, unless most of those are Turkish ones (a few short words).
  if (high > plain && turkish < high / 2) throw new Error(t('Lore-Forge could not tell how this text file was saved. Open it in a text editor, save it as UTF-8 and import it again.'));
  return data.toString('latin1').replace(/[\x80-\xff]/g, (c) => WINDOWS_1254[c.charCodeAt(0)] ?? c);
}

/** A manuscript file as chapters, named after the file for any text before its first heading. */
export async function readManuscript(file: string): Promise<{ name: string; chapters: ImportedChapter[] }> {
  const ext = extname(file).toLowerCase().slice(1);
  if (!(MANUSCRIPT_EXTS as readonly string[]).includes(ext)) throw new Error(t('Lore-Forge imports Word (.docx), Markdown and plain text files.'));
  if ((await stat(file)).size > MAX_BYTES) throw new Error(t('This file is too large to import.'));
  const name = basename(file, extname(file));
  const text = ext === 'docx' ? docxMarkdown(new Uint8Array(await readFile(file))) : decodeText(await readFile(file));
  return { name, chapters: splitManuscript(text, name) };
}
