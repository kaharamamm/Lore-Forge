/**
 * Two versions of one text (a chapter, an entry's text) that grew from the same older one, put together paragraph by
 * paragraph: what only one side changed is taken from that side. A line is a paragraph, as in the text box.
 */

/** A paragraph and the line breaks after it (none after the last one: `usualBreak`). */
interface Para {
  text: string;
  sep: string;
}

/** Base paragraphs `a` to `b` (without `b`) replaced by `paras`; `a === b` puts them in before `a`. */
interface Hunk {
  a: number;
  b: number;
  paras: Para[];
}

export interface MergedText {
  text: string;
  /** True when the second version changed a paragraph the first one changed too: the first one's stays. */
  lost: boolean;
}

/** Work a comparison may cost (cells of its table); past that, everything between the first and last change is one change. */
const MAX_CELLS = 4_000_000;
/** From this share of common words on, two paragraphs are one paragraph in two versions. */
const ALIKE = 0.5;

function split(text: string): Para[] {
  const out: Para[] = [];
  for (const m of text.matchAll(/([^\n]*)(\n|$)/g)) {
    if (!m[0]) continue;
    // Empty lines belong to the paragraph before them; at the very start they stand alone.
    if (!m[1]!.trim() && out.length) out[out.length - 1]!.sep += m[0];
    else out.push({ text: m[1]!, sep: m[2]! });
  }
  if (out.length) out[out.length - 1]!.sep = '';
  return out;
}

/** The break between two paragraphs in these texts: an empty line, unless they are written without any. */
function usualBreak(texts: readonly string[]): string {
  const inner = texts.map((t) => t.trim());
  return inner.some((t) => /\n[ \t]*\n/.test(t)) || !inner.some((t) => t.includes('\n')) ? '\n\n' : '\n';
}

/** Pairs of equal items, in order, as many as possible: [index in a, index in b]. */
function matches(a: readonly string[], b: readonly string[]): [number, number][] {
  const out: [number, number][] = [];
  let lo = 0;
  while (lo < a.length && lo < b.length && a[lo] === b[lo]) out.push([lo, lo++]);
  let ea = a.length;
  let eb = b.length;
  const tail: [number, number][] = [];
  while (ea > lo && eb > lo && a[ea - 1] === b[eb - 1]) tail.push([--ea, --eb]);
  const n = ea - lo;
  const m = eb - lo;
  if (n && m && (n + 1) * (m + 1) <= MAX_CELLS) {
    const w = m + 1;
    const best = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) best[i * w + j] = a[lo + i] === b[lo + j] ? best[(i + 1) * w + j + 1]! + 1 : Math.max(best[(i + 1) * w + j]!, best[i * w + j + 1]!);
    }
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[lo + i] === b[lo + j]) out.push([lo + i++, lo + j++]);
      else if (best[(i + 1) * w + j]! >= best[i * w + j + 1]!) i++;
      else j++;
    }
  }
  return [...out, ...tail.reverse()];
}

const words = (s: string): Set<string> => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
function likeness(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (!a.size || !b.size) return 0;
  let both = 0;
  for (const w of a) if (b.has(w)) both++;
  return (2 * both) / (a.size + b.size);
}

/** What `side` changed in `base`. Paragraphs reworded in a longer change are paired, so each is a change of its own. */
function hunksOf(base: readonly Para[], side: readonly Para[]): { hunks: Hunk[]; kept: Map<number, Para> } {
  const hunks: Hunk[] = [];
  const kept = new Map<number, Para>();
  /** Replaced by as many: each by the one in its place. Otherwise the whole stretch is one change. */
  const change = (a: number, b: number, i: number, j: number): void => {
    if (b > a && b - a === j - i) for (let k = 0; k < b - a; k++) hunks.push({ a: a + k, b: a + k + 1, paras: [side[i + k]!] });
    else hunks.push({ a, b, paras: side.slice(i, j) });
  };
  const between = (a: number, b: number, i: number, j: number): void => {
    if (a === b && i === j) return;
    const n = b - a;
    const m = j - i;
    if (n && m && n * m > 1 && n * m <= 20_000) {
      const from = base.slice(a, b).map((p) => words(p.text));
      const to = side.slice(i, j).map((p) => words(p.text));
      const w = m + 1;
      const best = new Float64Array((n + 1) * w);
      const alike = from.map((x) => to.map((y) => likeness(x, y)));
      const pair = (x: number, y: number): number => (alike[x]![y]! >= ALIKE ? best[(x + 1) * w + y + 1]! + alike[x]![y]! : -1);
      for (let x = n - 1; x >= 0; x--) for (let y = m - 1; y >= 0; y--) best[x * w + y] = Math.max(pair(x, y), best[(x + 1) * w + y]!, best[x * w + y + 1]!);
      let lastX = 0;
      let lastY = 0;
      const gap = (x: number, y: number): void => { if (x > lastX || y > lastY) change(a + lastX, a + x, i + lastY, i + y); };
      for (let x = 0, y = 0; x < n && y < m;) {
        if (pair(x, y) >= 0 && best[x * w + y] === pair(x, y)) {
          gap(x, y);
          hunks.push({ a: a + x, b: a + x + 1, paras: [side[i + y]!] });
          lastX = ++x;
          lastY = ++y;
        } else if (best[(x + 1) * w + y]! >= best[x * w + y + 1]!) x++;
        else y++;
      }
      gap(n, m);
      return;
    }
    change(a, b, i, j);
  };
  let a = 0;
  let i = 0;
  for (const [x, y] of matches(base.map((p) => p.text.trimEnd()), side.map((p) => p.text.trimEnd()))) {
    between(a, x, i, y);
    kept.set(x, side[y]!);
    a = x + 1;
    i = y + 1;
  }
  between(a, base.length, i, side.length);
  return { hunks, kept };
}

const sameParas = (a: readonly Para[], b: readonly Para[]): boolean => a.length === b.length && a.every((p, i) => p.text.trimEnd() === b[i]!.text.trimEnd());

/** How far apart two versions of a text are: the words and marks only one of them has. */
export function distance(a: string, b: string): number {
  if (a === b) return 0;
  const x = a.split('\n');
  const y = b.split('\n');
  const pairs = matches(x, y);
  const left = new Set(pairs.map((p) => p[0]));
  const right = new Set(pairs.map((p) => p[1]));
  const parts = (lines: string[], same: Set<number>): string[] => lines.filter((_, i) => !same.has(i)).join('\n').match(/[\p{L}\p{N}]+|[^\s]/gu) ?? [];
  const p = parts(x, left);
  const q = parts(y, right);
  return p.length + q.length - 2 * matches(p, q).length;
}

/** `first` and `second`, both grown from `base`. Where both changed the same paragraph, the first one's stays. */
export function mergeText(base: string, first: string, second: string): MergedText {
  if (first === second || second === base) return { text: first, lost: false };
  if (first === base) return { text: second, lost: false };
  const old = split(base);
  const one = hunksOf(old, split(first));
  const two = hunksOf(old, split(second));
  const all = [...one.hunks.map((h) => ({ ...h, side: 1 })), ...two.hunks.map((h) => ({ ...h, side: 2 }))].sort((x, y) => x.a - y.a || x.b - y.b || x.side - y.side);
  const out: Para[] = [];
  let lost = false;
  let at = 0;
  /** The line breaks after base paragraph `i`: the ones a side changed, else `usual`. */
  const sepOf = (i: number, usual: string, sides = [one, two]): string => sides.map((s) => s.kept.get(i)?.sep).find((s) => s && s !== old[i]!.sep) ?? usual;
  const keep = (to: number): void => {
    for (; at < to; at++) {
      const p = one.kept.get(at) ?? two.kept.get(at) ?? old[at]!;
      out.push({ text: p.text, sep: sepOf(at, old[at]!.sep || p.sep) });
    }
  };
  /** The paragraphs of a change only one side made, with the other side's line breaks if it changed those. */
  const alone = (h: Hunk, other: typeof one): Para[] => (h.b - h.a === 1 && h.paras.length === 1 ? [{ text: h.paras[0]!.text, sep: sepOf(h.a, h.paras[0]!.sep, [other]) }] : h.paras);
  /** The base paragraphs `a` to `b` as one side has them. */
  const as = (hunks: readonly Hunk[], a: number, b: number): Para[] => {
    const res: Para[] = [];
    let p = a;
    for (const h of hunks) {
      res.push(...old.slice(p, h.a), ...h.paras);
      p = h.b;
    }
    return [...res, ...old.slice(p, b)];
  };
  for (let i = 0; i < all.length;) {
    const group = [all[i]!];
    const from = all[i]!.a;
    let to = all[i]!.b;
    for (i++; i < all.length && all[i]!.a < to; i++) {
      group.push(all[i]!);
      to = Math.max(to, all[i]!.b);
    }
    keep(from);
    at = to;
    const mine = group.filter((h) => h.side === 1);
    const theirs = group.filter((h) => h.side === 2);
    if (mine.length && theirs.length) {
      const x = as(mine, from, to);
      const y = as(theirs, from, to);
      if (!sameParas(x, y)) lost = true;
      out.push(...x);
    } else if (theirs.length && from !== to) {
      // The same paragraph put in by both, by one of them as part of a longer change: once is enough.
      const twins = new Set(one.hunks.filter((h) => h.a === to || h.b === from).flatMap((h) => h.paras.map((p) => p.text.trim())));
      out.push(...theirs.flatMap((h) => alone(h, one)).filter((p, i) => !i || !twins.has(p.text.trim())));
    } else if (theirs.length) {
      // Both put something in at the same place: both stay, except a paragraph the first side has in its own version.
      const mineHere = one.hunks.filter((h) => h.a === from && h.b === from).flatMap((h) => h.paras);
      const beside = new Set(one.hunks.filter((h) => h.a < h.b && (h.a === from || h.b === from)).flatMap((h) => h.paras.map((p) => p.text.trim())));
      for (const p of theirs.flatMap((h) => h.paras)) {
        if (beside.has(p.text.trim())) continue;
        const twin = mineHere.find((q) => q.text.startsWith(p.text.trimEnd()) || likeness(words(q.text), words(p.text)) >= ALIKE);
        if (!twin) out.push(p);
        else if (!twin.text.startsWith(p.text.trimEnd())) lost = true;
      }
    } else out.push(...mine.flatMap((h) => alone(h, two)));
  }
  keep(old.length);
  const gap = usualBreak([first, second, base]);
  const text = out.map((p, i) => p.text + (i === out.length - 1 ? '' : p.sep || gap)).join('');
  return { text: text.trimEnd() + /\s*$/.exec(first)![0], lost };
}

/** Where a caret at `at` in `from` belongs in `to`: at the same place of the same line, or at the text's nearest unchanged part. */
export function moveCaret(from: string, to: string, at: number): number {
  const a = from.split('\n');
  const b = to.split('\n');
  let line = 0;
  let start = 0;
  while (start + a[line]!.length < at) start += a[line++]!.length + 1;
  const pair = matches(a, b).find(([x]) => x === line);
  if (pair) return b.slice(0, pair[1]).reduce((n, l) => n + l.length + 1, 0) + at - start;
  let same = 0;
  while (same < at && from[same] === to[same]) same++;
  if (same === at) return at;
  let tail = 0;
  while (tail < from.length - at && tail < to.length && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail++;
  return tail === from.length - at ? to.length - tail : Math.min(at, to.length);
}
