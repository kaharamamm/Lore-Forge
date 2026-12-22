/**
 * Changes made outside the app (an AI assistant through `lore mcp`, a text editor, git) while the user's own edits
 * are still waiting to be saved. A three-way merge keeps both: against what both sides started from (the file as the
 * app last read or wrote it), each side keeps what only it changed: field by field, and paragraph by paragraph in
 * the text (text-merge.ts). Where both changed the same field or paragraph, the user's edit wins. Files the user is
 * not editing take what is on disk, except that a file written from a version older than the user's last save (an
 * editor that had it open) does not take that save back.
 */
import { distance, mergeText } from './text-merge.ts';
import { parseChapter, parseEntry, parseIntended, parseStoryIgnored, sortChapters, type Entry, type IntendedMark, type StoryChapter, type StoryIgnore, type World } from '@lore-forge/core';

type Value = unknown;
const isObj = (v: Value): v is Record<string, Value> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Deep equality for parsed file contents; key order and undefined keys do not count. */
export function same(a: Value, b: Value): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => same(x, b[i]));
  }
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => same(a[k], b[k]));
  }
  return false;
}

/** One value: a side that left it as it was takes the other side's change; if both changed it, ours wins. Objects merge key by key. */
export function merge3<T>(base: T | undefined, ours: T | undefined, theirs: T | undefined): T | undefined {
  if (same(ours, base)) return theirs;
  if (same(theirs, base) || same(ours, theirs)) return ours;
  if (isObj(base) && isObj(ours) && isObj(theirs)) {
    const out: Record<string, Value> = {};
    for (const k of new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])) {
      const v = merge3(base[k], ours[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    }
    return out as T;
  }
  return ours;
}

/** Lists of records with a key (intended marks, ignored proposals): additions and removals from both sides are kept. */
export function mergeKeyed<T>(base: readonly T[], ours: readonly T[], theirs: readonly T[], key: (t: T) => string): T[] {
  const b = new Map(base.map((t) => [key(t), t]));
  const o = new Map(ours.map((t) => [key(t), t]));
  const th = new Map(theirs.map((t) => [key(t), t]));
  const out: T[] = [];
  for (const k of new Set([...o.keys(), ...th.keys(), ...b.keys()])) {
    const v = merge3(b.get(k), o.get(k), th.get(k));
    if (v !== undefined) out.push(v);
  }
  return out;
}

/** An entry or a chapter: merge3 for its fields, and its text paragraph by paragraph. */
function mergeFile<T extends { body: string }>(base: T | undefined, ours: T, theirs: T): { value: T; lost: boolean } {
  const value = merge3<T>(base, ours, theirs) ?? ours;
  if (!base) return { value, lost: ours.body !== theirs.body };
  const text = mergeText(base.body, ours.body, theirs.body);
  return { value: { ...value, body: text.text }, lost: text.lost };
}

export interface LiveMerge {
  world: World;
  /** Files in which both sides changed the same paragraph: the user's is in the world, the other one only on disk. */
  lost: string[];
  /** Entries, chapters and lists that mix the user's and the outside edits: they are written again. */
  rewrite: { entries: Entry[]; chapters: StoryChapter[]; intended: boolean; ignored: boolean };
}

/**
 * The world after files changed on disk. `cur` is what the app shows (with unsaved edits), `fresh` the world read
 * again, `changed` the paths that changed outside the app, `unsaved` the paths with edits not written yet, and
 * `base` gives a file's content as the app last read or wrote it, `older` the ones from before the app's saves of the
 * last moments, and `raw` the file's content now: another program may have started from the text before such a save,
 * so the version nearest to what it wrote is the one both sides are compared with.
 */
export function mergeLive(cur: World, fresh: World, changed: ReadonlySet<string>, unsaved: ReadonlySet<string>, base: (path: string) => string | undefined, older: (path: string) => readonly string[] = () => [], raw: (path: string) => string | undefined = () => undefined): LiveMerge {
  const lost: string[] = [];
  const startOf = (path: string, now: string | undefined): string | undefined => {
    const known = base(path);
    const from = older(path);
    if (known === undefined || now === undefined || !from.length) return known;
    // As near as the last save: then what the save changed is not in it, so it started before that save.
    return [...from, known].map((text) => ({ text, d: distance(text, now) })).reduce((a, b) => (b.d < a.d ? b : a)).text;
  };
  /** Exactly the text from before the last save: put back on purpose, or an old copy saved again. It cannot be told. */
  const back = (path: string, was: string | undefined): boolean => was !== undefined && was !== base(path) && raw(path) === was;
  const rewrite: LiveMerge['rewrite'] = { entries: [], chapters: [], intended: false, ignored: false };
  const curById = new Map(cur.entries.map((e) => [e.id, e]));
  const freshById = new Map(fresh.entries.map((e) => [e.id, e]));
  const entries: Entry[] = [];
  const files: Record<string, string> = {};
  for (const id of new Set([...curById.keys(), ...freshById.keys()])) {
    const ours = curById.get(id);
    const theirs = freshById.get(id);
    const path = cur.files[id] ?? fresh.files[id]!;
    let next: Entry | undefined;
    if (!changed.has(path) && !(theirs && changed.has(fresh.files[id]!))) next = ours ?? theirs;
    else if (ours && (unsaved.has(path) || (theirs && older(path).length))) {
      // Edited here (now, or saved a moment ago) and changed outside: both edits stay. Deleted outside while being
      // edited: the edit wins.
      const was = startOf(path, raw(path));
      const merged = theirs && (unsaved.has(path) || was !== base(path)) ? mergeFile<Entry>(was ? parseEntry(was).entry : undefined, ours, theirs) : { value: theirs ?? ours, lost: false };
      next = merged.value;
      if (merged.lost || back(path, was)) lost.push(path);
      if (!same(next, theirs)) rewrite.entries.push(next);
    } else next = theirs;
    if (!next) continue;
    entries.push(next);
    files[id] = theirs && !ours ? fresh.files[id]! : path;
  }
  entries.sort((a, b) => files[a.id]!.localeCompare(files[b.id]!));

  const curCh = new Map((cur.story ?? []).map((c) => [c.file, c]));
  const freshCh = new Map((fresh.story ?? []).map((c) => [c.file, c]));
  const story: StoryChapter[] = [];
  for (const file of new Set([...curCh.keys(), ...freshCh.keys()])) {
    const ours = curCh.get(file);
    const theirs = freshCh.get(file);
    let next: StoryChapter | undefined;
    if (!changed.has(file)) next = ours ?? theirs;
    else if (ours && (unsaved.has(file) || (theirs && older(file).length))) {
      const was = startOf(file, raw(file));
      const merged = theirs && (unsaved.has(file) || was !== base(file)) ? mergeFile<StoryChapter>(was ? parseChapter(was, file).chapter : undefined, ours, theirs) : { value: theirs ?? ours, lost: false };
      next = merged.value;
      if (merged.lost || back(file, was)) lost.push(file);
      if (!same(next, theirs)) rewrite.chapters.push(next);
    } else next = theirs;
    if (next) story.push(next);
  }

  const list = <T,>(file: string, ours: readonly T[], theirs: readonly T[], read: (text: string) => readonly T[], key: (t: T) => string): { value: T[]; again: boolean } => {
    if (!changed.has(file)) return { value: [...ours], again: false };
    if (!unsaved.has(file)) return { value: [...theirs], again: false };
    const was = base(file);
    const value = mergeKeyed(was ? read(was) : [], ours, theirs, key);
    return { value, again: !same(value, theirs) };
  };
  const intended = list<IntendedMark>('intended.json', cur.intended, fresh.intended, (t) => parseIntended(t).intended, (m) => m.warningId);
  const ignored = list<StoryIgnore>('story-ignored.json', cur.storyIgnored ?? [], fresh.storyIgnored ?? [], (t) => parseStoryIgnored(t).ignored, (i) => i.key);
  rewrite.intended = intended.again;
  rewrite.ignored = ignored.again;

  const world: World = {
    ...cur,
    manifest: changed.has('world.json') ? fresh.manifest : cur.manifest,
    entries,
    files,
    issues: fresh.issues,
    intended: intended.value,
    story: sortChapters(story),
    storyIgnored: ignored.value,
  };
  return { world, lost, rewrite };
}
