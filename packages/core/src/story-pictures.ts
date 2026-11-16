/**
 * Pictures in a chapter. A picture is a line of its own in the chapter's text, written the Markdown way:
 *
 *   ![The well at dawn](images/story/01-the-well/20260101-120000.png)
 *
 * The words between the square brackets are the caption (they may be left out); the path is inside the book's folder.
 * The Story Book sets the picture there, between the paragraphs before and after it, as wide as the text, with the
 * caption under it. Everything that reads a chapter as prose (the word count, the proposals and checks, read aloud)
 * leaves these lines out.
 */

/** Where the app and the AI tools keep the pictures made or chosen for chapters. */
export const STORY_PICTURES_FOLDER = 'images/story';

export interface ChapterPicture {
  /** The line in the chapter's text, without its line break. */
  start: number;
  end: number;
  caption: string;
  /** Path inside the book's folder, with forward slashes. */
  file: string;
  /** The path as written, between the round brackets. */
  pathStart: number;
  pathEnd: number;
}

const LINE = /^[ \t]*!\[([^\]\n]*)\]\(([^()\n]*)\)[ \t]*$/gm;

/** A path as written in a picture line, as a file path: %20 and the like decoded, a leading ./ dropped. */
function filePath(written: string): string {
  const t = written.trim().replace(/\\/g, '/').replace(/^\.\//, '');
  try {
    return decodeURI(t);
  } catch {
    return t;
  }
}

/** The pictures of a chapter, in the order they stand in its text. */
export function chapterPictures(body: string): ChapterPicture[] {
  if (!body.includes('![')) return [];
  const out: ChapterPicture[] = [];
  for (const m of body.matchAll(LINE)) {
    const file = filePath(m[2]!);
    if (!file) continue;
    const pathStart = m.index + m[0].indexOf('](', m[0].indexOf('![')) + 2;
    out.push({ start: m.index, end: m.index + m[0].length, caption: m[1]!.trim(), file, pathStart, pathEnd: pathStart + m[2]!.length });
  }
  return out;
}

/** The line that shows a picture. The caption loses what would end it early (a closing bracket, a line break). */
export function pictureLine(file: string, caption = ''): string {
  const words = caption.replace(/\s+/g, ' ').replace(/[[\]]/g, '').trim();
  return `![${words}](${encodeURI(file.replace(/\\/g, '/')).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'))})`;
}

/**
 * A chapter's text with its picture lines blanked: each becomes spaces of the same length, so every place in the
 * text keeps its number. For whatever reads the text as prose.
 */
export function proseOnly(body: string): string {
  const pics = chapterPictures(body);
  if (!pics.length) return body;
  let out = '';
  let at = 0;
  for (const p of pics) {
    out += body.slice(at, p.start) + ' '.repeat(p.end - p.start);
    at = p.end;
  }
  return out + body.slice(at);
}

/** Whether a stretch of the text touches the path of a picture line: a path is a file name, never changed as text. */
export function inPicturePath(pics: readonly ChapterPicture[], start: number, end: number): boolean {
  return pics.some((p) => start < p.pathEnd && end > p.pathStart);
}

/**
 * Puts a picture line into a chapter as a paragraph of its own: after the paragraph the caret is in (before it when
 * the caret is at its very start), with one empty line on each side. Returns the new text and where the caret goes
 * (the end of the picture line).
 */
export function insertPicture(body: string, at: number, line: string): { body: string; caret: number } {
  const pos = Math.max(0, Math.min(at, body.length));
  // The paragraph around the caret: from the empty line before it to the empty line after it.
  const before = body.lastIndexOf('\n\n', Math.max(0, pos - 1));
  const paraStart = before < 0 ? 0 : before + 2;
  const after = body.indexOf('\n\n', pos);
  const paraEnd = after < 0 ? body.length : after;
  const atStart = body.slice(paraStart, pos).trim() === '' && body.slice(pos, paraEnd).trim() !== '';
  const cut = atStart ? paraStart : paraEnd;
  const head = body.slice(0, cut).replace(/\s+$/, '');
  const tail = body.slice(cut).replace(/^\s+/, '');
  const start = head ? `${head}\n\n` : '';
  const out = `${start}${line}${tail ? `\n\n${tail}` : '\n'}`;
  return { body: out, caret: start.length + line.length };
}

/** Takes a picture line out of a chapter, with the empty line that went with it. */
export function removePicture(body: string, pic: Pick<ChapterPicture, 'start' | 'end'>): string {
  const head = body.slice(0, pic.start).replace(/\s+$/, '');
  const tail = body.slice(pic.end).replace(/^\s+/, '');
  return head && tail ? `${head}\n\n${tail}` : head ? `${head}\n` : tail;
}

/** The same picture line with another caption. */
export function captionPicture(body: string, pic: ChapterPicture, caption: string): string {
  return body.slice(0, pic.start) + pictureLine(pic.file, caption) + body.slice(pic.end);
}
