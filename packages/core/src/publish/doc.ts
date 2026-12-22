/**
 * A small, renderer-neutral document model shared by the World Codex and the Story Book.
 * The same Doc becomes Markdown (toMarkdown, here in core) and PDF (@lore-forge/pdf).
 * Inline text may use **bold** and *italic*; single newlines are kept as line breaks.
 */
import { formatDate, formatYearless, parseDate, type ParsedDate } from '../dates.ts';
import { msg, verbatim } from '../i18n.ts';
import type { IconName } from '../icons.ts';
import type { CoverArt } from '../cover.ts';
import type { BookSettings, Calendar, DropCapStyle, TrimSize } from '../types.ts';
import type { WorldIndex } from '../world-index.ts';
import { chapterPictures } from '../story-pictures.ts';

export type Block =
  /**
   * `toc` headings appear in the table of contents and the PDF outline. `icon` is drawn before the text and
   * `mark` after it (e.g. a tombstone); both are optional decorations, the text alone says everything.
   */
  /**
   * `opener`: a chapter opening in a print book: starts at the top of a new page (a right-hand one when the book asks
   * for right-hand chapters), without running head or page number.
   */
  /** `stamp`: a chapter opener's date (with era), set small at the top right of the opening page. */
  | { kind: 'heading'; level: 1 | 2 | 3; text: string; anchor?: string; toc?: boolean; newPage?: boolean; opener?: boolean; icon?: IconName; mark?: IconName; stamp?: string }
  /** `dropCap`: the first paragraph of a chapter, set with a large initial letter. */
  | { kind: 'para'; text: string; style?: 'lead' | 'muted'; dropCap?: boolean }
  /** A front-matter page of a print book, always on its own page. */
  | { kind: 'front'; role: FrontRole; lines: string[] }
  | { kind: 'facts'; rows: [label: string, value: string][] }
  /** With `start` a numbered list, counted from there; without it, bullets. */
  | { kind: 'list'; items: string[]; start?: number }
  /** A passage set in from both sides (lines starting with ">"), one text per paragraph. */
  | { kind: 'quote'; paras: string[] }
  /** A scene break: a line of its own such as "* * *" in the story, set as a centred mark with space around it. */
  | { kind: 'break' }
  /**
   * `file` is relative to the world folder. With `pins` the picture is a map: drawn as large as the page allows, each
   * place a numbered disc at its spot, and the places listed by number under it. `illustration`: a picture set in the
   * running text (a chapter's picture line): as wide as the text, its caption small and in italics under it, or no
   * caption at all.
   */
  | { kind: 'image'; file: string; caption: string; details: string[]; pins?: MapMark[]; illustration?: boolean }
  /** Ready-to-copy text such as an image prompt; monospace in the PDF, a code block in Markdown. */
  | { kind: 'prompt'; label: string; text: string }
  | { kind: 'box'; title: string; blocks: Block[] }
  | { kind: 'toc' };

/** A numbered place on a map picture: x and y in percent of the picture from its left and top edges; `id` is the place's entry. */
export interface MapMark { n: number; x: number; y: number; name: string; id?: string }

/**
 * Front matter, in book order, each on its own page: title page (title, subtitle, author, publisher), copyright
 * page, then the optional dedication and epigraph (lines: the quote, then its source). There is no half-title: the
 * cover already carries the title alone, and a second title page right after it read as a repeat.
 */
export type FrontRole = 'title' | 'copyright' | 'dedication' | 'epigraph';

/** Page sizes in PDF points (1/72 in) and margins: `inside` is the gutter (binding) side, mirrored on facing pages. */
export interface Trim { id: TrimSize; label: string; width: number; height: number; inside: number; outside: number; top: number; bottom: number }
export const TRIMS: Record<TrimSize, Trim> = {
  '6x9': { id: '6x9', label: '6 × 9 in (trade paperback)', width: 432, height: 648, inside: 63, outside: 45, top: 54, bottom: 58 },
  '5.5x8.5': { id: '5.5x8.5', label: '5.5 × 8.5 in (digest)', width: 396, height: 612, inside: 60, outside: 42, top: 52, bottom: 56 },
  a5: { id: 'a5', label: 'A5 (148 × 210 mm)', width: 419.53, height: 595.28, inside: 60, outside: 43, top: 52, bottom: 56 },
  a4: { id: 'a4', label: 'A4 (210 × 297 mm)', width: 595.28, height: 841.89, inside: 78, outside: 60, top: 68, bottom: 72 },
  letter: { id: 'letter', label: 'US Letter (8.5 × 11 in)', width: 612, height: 792, inside: 78, outside: 60, top: 66, bottom: 70 },
};
export const DEFAULT_TRIM: TrimSize = '6x9';

/** Body and chapter title fonts the Story Book offers: the PDF embeds them, the preview shows them. */
export const BOOK_FONTS: readonly string[] = ['DejaVu Serif', 'DejaVu Sans', 'EB Garamond', 'Cormorant Garamond', 'Caladea', 'Liberation Serif', 'Playfair Display', 'Carlito', 'Liberation Sans'];
/** Extra fonts for chapter titles only (no italic or too ornate for running text). */
export const TITLE_FONTS: readonly string[] = ['Cinzel Decorative', 'IM Fell English', 'Almendra', 'MedievalSharp', 'Uncial Antiqua', 'Metamorphous', 'Pirata One', 'UnifrakturMaguntia'];

/** The Story Book's typography with every default filled in: what the preview, the PDF and the Word file all use. */
export interface BookLook {
  bodyFont: string;
  bodySize: number;
  bodyColor: string;
  chapterFont: string;
  chapterSize: number;
  chapterColor: string;
  lineSpacing: number;
  margins: 'narrow' | 'normal' | 'wide';
  dropCap: DropCapStyle;
  dateStamps: boolean;
  /** Cover title colour override; without it the cover's own colour. */
  coverTitleColor?: string;
  /** Multipliers of the default cover title and author sizes. */
  coverTitleScale: number;
  authorScale: number;
}
export const DEFAULT_LOOK: BookLook = {
  bodyFont: 'DejaVu Serif', bodySize: 10.5, bodyColor: '#222222', chapterFont: 'DejaVu Serif', chapterSize: 19, chapterColor: '#3d2a14',
  lineSpacing: 1.45, margins: 'normal', dropCap: 'raised', dateStamps: true, coverTitleScale: 1, authorScale: 1,
};
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const num = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const font = (v: unknown, list: readonly string[], d: string): string => (typeof v === 'string' && list.some((f) => f.toLowerCase() === v.trim().toLowerCase()) ? list.find((f) => f.toLowerCase() === v.trim().toLowerCase())! : d);

/** world.json "book" settings to a full look: unknown or out-of-range values fall back to the defaults. */
export function bookLook(b: BookSettings = {}): BookLook {
  const bodyFont = font(b.bodyFont, BOOK_FONTS, DEFAULT_LOOK.bodyFont);
  return {
    bodyFont,
    bodySize: num(b.bodySize, 8, 16, DEFAULT_LOOK.bodySize),
    bodyColor: HEX6.test(b.bodyColor ?? '') ? b.bodyColor! : DEFAULT_LOOK.bodyColor,
    chapterFont: font(b.chapterFont, [...BOOK_FONTS, ...TITLE_FONTS], bodyFont),
    chapterSize: num(b.chapterSize, 12, 40, DEFAULT_LOOK.chapterSize),
    chapterColor: HEX6.test(b.chapterColor ?? '') ? b.chapterColor! : DEFAULT_LOOK.chapterColor,
    lineSpacing: num(b.lineSpacing, 1, 2.2, DEFAULT_LOOK.lineSpacing),
    margins: b.margins === 'narrow' || b.margins === 'wide' ? b.margins : 'normal',
    dropCap: b.dropCap === 'none' || b.dropCap === 'dropped' ? b.dropCap : 'raised',
    dateStamps: b.dateStamps !== false,
    ...(HEX6.test(b.coverTitleColor ?? '') ? { coverTitleColor: b.coverTitleColor! } : {}),
    coverTitleScale: num(b.coverTitleSize, 50, 200, 100) / 100,
    authorScale: num(b.authorSize, 50, 200, 100) / 100,
  };
}

/** A trim with the look's margins: narrow takes a quarter off every margin, wide adds 30 %. */
export function trimFor(id: TrimSize, margins: BookLook['margins'] = 'normal'): Trim {
  const t = TRIMS[id] ?? TRIMS[DEFAULT_TRIM];
  const k = margins === 'narrow' ? 0.75 : margins === 'wide' ? 1.3 : 1;
  return k === 1 ? t : { ...t, inside: t.inside * k, outside: t.outside * k, top: t.top * k, bottom: t.bottom * k };
}

export interface Doc {
  kind: 'codex' | 'book';
  /** Used in PDF metadata, running footers and the Markdown title. */
  title: string;
  /** Cover page: big title, subtitle, then small lines (the Story Book: the author only), drawn over the world's cover art when `art` is set. */
  cover: { title: string; subtitle: string; lines: string[]; art?: CoverArt };
  blocks: Block[];
  /**
   * Print layout (the Story Book): trim size, mirrored margins and front matter after the cover; running heads show
   * `title` on left pages and the chapter on right pages. Every front page and chapter starts a new page; with
   * `rightHand` (for printed books) they start on right-hand pages, with blank pages added where needed.
   */
  print?: { trim: TrimSize; rightHand?: boolean; look?: BookLook };
  /** The language of the book's own text (BCP 47: "en", "tr"), for hyphenation, capitals and file metadata. */
  lang?: string;
  /** The book's author, for the files' metadata. */
  author?: string;
}

const TURKISH_LETTER = /[ğĞıİşŞ]/;
/**
 * The language a text is written in, as far as the exports and the voices need it: "tr" when enough of its words have
 * a letter only Turkish uses (ğ, ı, ş, İ), else "en". Words with a capital are left out, since they may be names: an
 * English story whose hero is called Ayşe stays English. A text too short for that is Turkish when an ordinary word
 * says so, or several different words of any kind do.
 */
export function textLanguage(text: string): 'tr' | 'en' {
  const words = text.match(/\p{L}+/gu) ?? [];
  const plain = words.filter((w) => /^\p{Ll}/u.test(w));
  const turkish = plain.filter((w) => TURKISH_LETTER.test(w)).length;
  if (plain.length >= 8) return turkish / plain.length > 0.05 ? 'tr' : 'en';
  return turkish > 0 || new Set(words.filter((w) => TURKISH_LETTER.test(w))).size >= 3 ? 'tr' : 'en';
}

export interface InlineRun { text: string; bold: boolean; italic: boolean }

/** Splits **bold**, *italic*, _italic_ and ***bold italic*** (also **_so_** and _**so**_) spans. */
export function inlineRuns(line: string): InlineRun[] {
  return line
    .split(/(\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|\*[^*\s][^*\n]*\*|_[^_\s][^_\n]*_)/)
    // The marked spans are the odd parts; the text between them stays as it is written.
    .map((s, i): InlineRun => {
      const run: InlineRun = { text: s, bold: false, italic: false };
      while (i % 2) {
        const mark = /^(\*\*|\*|_)[^\n]+\1$/.exec(run.text)?.[1];
        if (!mark || run.text.length <= 2 * mark.length || (mark === '**' ? run.bold : run.italic)) break;
        run.text = run.text.slice(mark.length, -mark.length);
        if (mark === '**') run.bold = true;
        else run.italic = true;
      }
      return run;
    })
    .filter((r) => r.text !== '');
}

/** Split blocks into page-like sheets for an on-screen preview: a new sheet at every `newPage` heading, front-matter page and contents. */
export function docSheets(blocks: readonly Block[]): Block[][] {
  const out: Block[][] = [[]];
  let alone = false;
  for (const b of blocks) {
    const starts = (b.kind === 'heading' && b.newPage) || b.kind === 'front' || b.kind === 'toc';
    if ((starts || alone) && out[out.length - 1]!.length) out.push([]);
    out[out.length - 1]!.push(b);
    alone = b.kind === 'front';
  }
  return out.filter((s) => s.length);
}

/** First unstyled paragraph after each chapter opener gets the drop cap (sub-headings, date lines and a quote may come first). */
export function markDropCaps(blocks: Block[]): Block[] {
  let waiting = false;
  return blocks.map((b) => {
    if (b.kind === 'heading' && b.level === 1) { waiting = !!b.opener; return b; }
    if (waiting && b.kind === 'para' && !b.style && /^\p{L}/u.test(b.text.replace(/^[*_“"‘']+/, ''))) { waiting = false; return { ...b, dropCap: true }; }
    if (waiting && (b.kind === 'list' || b.kind === 'box' || b.kind === 'facts')) waiting = false;
    return b;
  });
}

export const anchorOf = (entryId: string): string => `entry-${entryId}`;

/** Replace [[id]], [[Name]], [[id|label]] and @id with display names. Unknown targets keep their written text. */
export function resolveLinks(text: string, ix: WorldIndex): string {
  return text
    .replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]*))?\]\]/g, (_m, ref: string, label?: string) => label?.trim() || ix.resolve(ref.trim())?.name || ref.trim())
    .replace(/(^|[\s(])@([A-Za-z0-9][\w-]*)/g, (m, pre: string, id: string) => {
      const e = ix.resolve(id);
      return e ? `${pre}${e.name}` : m;
    });
}

/**
 * Markdown body -> blocks: paragraphs, `#` headings (level 3), `-`/`*` lists, numbered lists (`1.` or `1)`), quotes
 * (`>`), and a picture for each picture line (`![caption](path)` on a line of its own, see story-pictures.ts). Links
 * resolved to names. A numbered list has at least two numbers in a row: one number alone is how a sentence may start
 * ("1. Dünya Savaşı" in Turkish). A year ("1914. ...") never starts one.
 */
/** A line that only breaks a scene: "* * *", "***", "- - -", "~~~", "###" (three or more of one kind of mark). */
export const SCENE_BREAK = /^\s*([*#~=_-])(?:\s*\1){2,}\s*$/;

const QUOTED = /^\s*(?:>\s?)+/;
const NUMBERED = /^\s*(\d{1,3})[.)]\s+(\S.*)$/;

export function bodyBlocks(body: string, ix: WorldIndex): Block[] {
  const out: Block[] = [];
  /** Numbered lines standing alone, as typed: a list only when the next number follows (settled at the end). */
  const alone = new Map<Block, string>();
  /** A paragraph's lines: its quoted lines and its numbered ones are blocks of their own, the rest is prose. */
  const marked = (lines: string[]): void => {
    let plain: string[] = [];
    const settle = (): void => { if (plain.length) out.push({ kind: 'para', text: plain.join('\n') }); plain = []; };
    for (let i = 0; i < lines.length;) {
      let end = i;
      while (end < lines.length && QUOTED.test(lines[end]!)) end++;
      const quoted = lines.slice(i, end).map((l) => l.replace(QUOTED, '').trimEnd()).join('\n').split(/\n{2,}/).map((p) => p.replace(/^\n+|\n+$/g, '')).filter((p) => p);
      if (quoted.length) {
        settle();
        const last = out[out.length - 1];
        // Quoted paragraphs with an empty line between them are one quote.
        if (last?.kind === 'quote') last.paras.push(...quoted);
        else out.push({ kind: 'quote', paras: quoted });
        i = end;
        continue;
      }
      const first = NUMBERED.exec(lines[i]!);
      const items = first ? [first[2]!] : [];
      for (end = i + 1; first && end < lines.length; end++) {
        const next = NUMBERED.exec(lines[end]!);
        if (!next || Number(next[1]) !== Number(first[1]) + items.length) break;
        items.push(next[2]!);
      }
      // After other lines of the same paragraph a list starts at 1: a line of prose may begin with any number.
      if (first && (items.length > 1 ? !plain.length || first[1] === '1' : lines.length === 1)) {
        settle();
        const list: Block = { kind: 'list', items, start: Number(first[1]) };
        const last = out[out.length - 1];
        if (last?.kind === 'list' && last.start !== undefined && last.start + last.items.length === list.start) {
          last.items.push(...items);
          alone.delete(last);
        } else {
          if (items.length === 1) alone.set(list, lines[i]!);
          out.push(list);
        }
        i += items.length;
      } else plain.push(lines[i++]!);
    }
    settle();
  };
  const prose = (part: string): void => {
    for (const chunk of resolveLinks(part, ix).split(/\n\s*\n/)) {
      const text = chunk.replace(/^\n+|\s+$/g, '');
      if (!text) continue;
      const lines = text.split('\n');
      if (lines.length === 1 && SCENE_BREAK.test(text)) out.push({ kind: 'break' });
      else if (lines.length === 1 && /^#{1,6}\s/.test(text)) out.push({ kind: 'heading', level: 3, text: text.replace(/^#+\s*/, '') });
      else if (lines.every((l) => /^\s*[-*+]\s+/.test(l))) out.push({ kind: 'list', items: lines.map((l) => l.replace(/^\s*[-*+]\s+/, '')) });
      else marked(lines);
    }
  };
  const text = body.replace(/\r\n/g, '\n');
  let at = 0;
  // A picture line ends the paragraph before it and starts a new one after it, with or without empty lines around it.
  for (const p of chapterPictures(text)) {
    prose(text.slice(at, p.start));
    out.push({ kind: 'image', file: p.file, caption: resolveLinks(p.caption, ix), details: [], illustration: true });
    at = p.end;
  }
  prose(text.slice(at));
  return out.map((b) => (alone.has(b) ? { kind: 'para', text: alone.get(b)! } : b));
}

/** Date with its era always spelled out, e.g. "1920 AS", "c. 200 OK". */
export function dateWithEra(d: ParsedDate, calendar: Calendar): string {
  return formatDate(d, { ...calendar, defaultEra: '' });
}

/** Text of a date field for documents: "1920 AS", or the raw text marked unreadable. */
export function showDate(text: string | undefined, ix: WorldIndex): string | undefined {
  if (text === undefined || text.trim() === '') return undefined;
  const r = parseDate(text, ix.calendar);
  if (r.kind === 'date') return dateWithEra(r.date, ix.calendar);
  if (r.kind === 'yearless') return msg`${formatYearless(r)} (year unknown)`;
  return r.kind === 'unknown' ? msg`unknown` : msg`${verbatim(text)} (unreadable date)`;
}
