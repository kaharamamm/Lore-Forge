import { bodyLinks } from '../links.ts';
import { lookAt, lookVisual } from '../looks.ts';
import { chapterDate } from '../story.ts';
import { proseOnly } from '../story-pictures.ts';
import { VISUAL_FIELDS, type Entry, type EntryType, type Look, type Place, type StoryChapter } from '../types.ts';
import type { WorldIndex } from '../world-index.ts';
import { resolveLinks, showDate } from './doc.ts';

export interface ArtBrief {
  /** One ready-to-use text-to-image prompt. */
  prompt: string;
  /** Characters and items: a 3D turnaround sheet brief. */
  turnaround?: string;
  /** Labels of visual fields that are empty; filling them makes the brief better. */
  missing: string[];
}

const ART_TYPES = new Set<Entry['type']>(['character', 'place', 'item', 'event']);
const sentence = (s: string): string => {
  const t = s.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
};

/** The view a picture of an entry gets when none is asked for. */
export const PICTURE_VIEW: Record<EntryType, string> = { character: 'three-quarter', place: 'establishing', faction: 'emblem', item: 'front', event: 'scene', note: 'illustration' };

/**
 * A ready text-to-image prompt for a picture of an entry (or one of its looks) in a view: its art brief (factions
 * and notes have none: the same parts, said plainly) and a hint for the view. The app and the AI tools both use it.
 */
export function picturePrompt(entry: Entry, ix: WorldIndex, view: string, look?: Look): string {
  const brief = artBrief(entry, ix, look);
  const visual = Object.values(lookVisual(entry, look));
  const lookLine = look ? ` As they look in "${look.name || look.id}"${look.reason?.trim() ? `: ${look.reason.trim().replace(/\.$/, '')}` : ''}.` : '';
  const base = brief?.prompt ?? `${entry.type === 'faction' ? `Emblem and banner design for ${entry.name}` : `Illustration of ${entry.name}`}.${entry.summary ? ` ${entry.summary}` : ''}${lookLine}${visual.length ? ` ${visual.join(' ')}` : ''} Setting: the world of ${ix.world.manifest.name}.`;
  const viewHint = view === 'a-pose' ? ' Full body, neutral A-pose, plain background.' : view === 'front' && entry.type === 'character' ? ' Full body, front view.' : '';
  return `${base}${viewHint} No text, no captions, no watermark.`;
}

/** The first sentence of a text, at most about `max` characters (cut at a word). */
function firstSentence(text: string | undefined, max = 90): string {
  const s = (text ?? '').trim().split(/(?<=[.!?])\s/)[0] ?? '';
  if (s.length <= max) return s.replace(/[.!?]$/, '');
  return `${s.slice(0, s.lastIndexOf(' ', max)).replace(/[,;:]$/, '')}…`;
}

/**
 * A ready text-to-image prompt for a map picture: what it covers (one place, or the whole world), the places to show
 * with a few words on each, and where each lies: the places in it and the places in those, nearest first. No text
 * on the picture: image models spell names badly, and the app puts the names on the map with its pins.
 */
export function mapPrompt(ix: WorldIndex, place?: string): string {
  const places = ix.entries.filter((e): e is Place => e.type === 'place');
  const centre = place ? places.find((p) => p.id === ix.resolve(place)?.id) : undefined;
  const parentOf = (p: Place): Place | undefined => (p.partOf ? places.find((x) => x.id === ix.resolve(p.partOf!)?.id) : undefined);
  /** How many steps down from the centre (or from the top, for the whole world); undefined when outside it. */
  const depth = (p: Place): number | undefined => {
    let d = 0;
    for (let at: Place | undefined = p, seen = 0; at && seen < 20; at = parentOf(at), seen++) {
      if (centre && at.id === centre.id) return d;
      d++;
    }
    return centre ? undefined : d - 1;
  };
  const shown = places
    .map((p) => ({ p, d: depth(p) }))
    .filter((x): x is { p: Place; d: number } => x.d !== undefined && x.d <= 2 && (!centre || x.d > 0))
    .sort((a, b) => a.d - b.d || a.p.name.localeCompare(b.p.name))
    .slice(0, 14)
    .map(({ p }) => {
      const about = firstSentence(p.summary);
      const parent = parentOf(p);
      const where = parent && parent.id !== centre?.id ? `, in ${parent.name}` : '';
      return `${p.name}${about ? ` (${about})` : ''}${where}`;
    });
  const world = ix.world.manifest.name;
  const what = centre ? `A map of ${centre.name}${firstSentence(centre.summary) ? ` (${firstSentence(centre.summary)})` : ''}, in the world of ${world}` : `A map of the world of ${world}`;
  const list = shown.length ? ` Show these places, each where it would lie: ${shown.join('; ')}.` : '';
  return `${what}, seen from above.${list} Hand-drawn fantasy map with terrain, coasts, rivers and roads. No text, no labels, no names, no captions, no watermark.`;
}

/** A prompt with the book's art style added (when it does not say it already). */
export function withArtStyle(prompt: string, artStyle: string | undefined): string {
  const style = artStyle?.trim();
  return style && !prompt.toLowerCase().includes(style.toLowerCase()) ? `${prompt} Style: ${style}.` : prompt;
}

/**
 * Build an art brief from an entry's name, summary and visual description. Characters, places, items and events only.
 * With a look: that look's description (the Default one with what the look changes), and why it looks that way.
 */
export function artBrief(entry: Entry, ix: WorldIndex, look?: Look): ArtBrief | undefined {
  if (!ART_TYPES.has(entry.type)) return undefined;
  const v = lookVisual(entry, look);
  const fields = VISUAL_FIELDS[entry.type];
  const missing = fields.filter((f) => !v[f.key]?.trim()).map((f) => f.label);
  const described = fields.filter((f) => v[f.key]?.trim()).map((f) => `${f.label}: ${sentence(v[f.key]!)}`);
  const traits = (keys: string[]) => fields.filter((f) => keys.includes(f.key) && v[f.key]?.trim()).map((f) => `${f.label}: ${sentence(v[f.key]!)}`);
  const lookLine = look ? ` As they look in "${look.name || look.id}"${look.reason?.trim() ? `: ${look.reason.trim().replace(/\.$/, '')}` : ''}.` : '';
  const about = `${entry.summary ? ` ${sentence(entry.summary)}` : ''}${lookLine}`;
  const world = `Setting: the world of ${ix.world.manifest.name}.`;
  const join = (...parts: (string | undefined | false)[]) => parts.filter(Boolean).join(' ');

  switch (entry.type) {
    case 'character': {
      const d = (k: string) => (typeof entry.details?.[k] === 'string' ? (entry.details[k] as string).trim() : '');
      const races = entry.race?.split(',').map((r) => r.trim()).filter(Boolean).join(' and ') ?? '';
      const who = [d('gender'), races, d('occupation')].filter(Boolean).join(' ');
      const titled = d('title') && !entry.name.toLowerCase().startsWith(d('title').toLowerCase()) ? `${d('title')} ${entry.name}` : entry.name;
      const build = v['build']?.trim();
      const props = v['props']?.trim();
      return {
        prompt: join(`Full-body character concept art of ${titled}${who ? `, a ${who}` : ''}.${about}`, ...described, world, 'Clear silhouette, readable costume details.'),
        turnaround: join(
          `3D turnaround reference sheet of ${titled}${who ? ` (${who})` : ''}.`,
          'Neutral A-pose, arms slightly away from the body, relaxed hands, neutral expression.',
          `Five views side by side: front, back, left, right and three-quarter, same scale and the same height in every view${build ? ` (${build.replace(/\.$/, '')})` : ''}.`,
          'Plain light-grey background, flat even lighting, no cast shadows, no motion blur, no text.',
          props ? `Props: only ${props.replace(/\.$/, '')}.` : 'No props.',
          ...traits(['appearance', 'clothing', 'palette', 'features']),
        ),
        missing,
      };
    }
    case 'item': {
      const size = v['size']?.trim();
      return {
        prompt: join(`Detailed prop concept art of ${entry.name}, shown alone.${about}`, ...described, world),
        turnaround: join(
          `3D turnaround reference sheet of ${entry.name}, a single object.`,
          'Neutral resting orientation, centred, not held by anyone.',
          `Views side by side: front, back, left, right, three-quarter and top, same scale in every view${size ? ` (${size.replace(/\.$/, '')})` : ''}.`,
          'Plain light-grey background, flat even lighting, no cast shadows, no other props, no text.',
          ...traits(['material', 'details']),
        ),
        missing,
      };
    }
    case 'place':
      return { prompt: join(`Wide establishing shot of ${entry.name}.${about}`, ...described, world, 'No text or labels.'), missing };
    case 'event': {
      const place = entry.place ? ix.nameOf(entry.place) : undefined;
      const date = showDate(entry.date, ix);
      // Half-filled rows (an empty id, as the editor saves them) name nobody.
      const who = (entry.participants ?? []).filter((p) => p.id?.trim()).map((p) => ix.nameOf(p.id));
      // Each one as they look on the day: a look that started before the event shows, not the Default one.
      const when = ix.date(entry.date);
      const looks = when ? (entry.participants ?? []).flatMap((p) => {
        const e = ix.resolve(p.id);
        const lk = e && lookAt(e, when, ix);
        if (!e || !lk) return [];
        const changed = VISUAL_FIELDS[e.type].filter((f) => lk.visual?.[f.key]?.trim()).map((f) => `${f.label.toLowerCase()}: ${lk.visual![f.key]!.trim().replace(/\.$/, '')}`);
        return [`${e.name} as in "${lk.name || lk.id}"${lk.reason?.trim() ? ` (${lk.reason.trim().replace(/\.$/, '')})` : ''}${changed.length ? `: ${changed.join('; ')}` : ''}.`];
      }) : [];
      return {
        prompt: join(
          `Illustration of the scene "${entry.name}"${place ? ` at ${place}` : ''}${date ? ` (${date})` : ''}.${about}`,
          ...described,
          who.length ? `Shows: ${who.join(', ')}.` : undefined,
          ...looks,
          world, 'Cinematic composition, no text.',
        ),
        missing,
      };
    }
    default:
      return undefined;
  }
}

/** What a picture for a moment in a chapter shows, and the prompt that asks for it. */
export interface SceneBrief {
  /** A ready text-to-image prompt (the book's art style is added with withArtStyle). */
  prompt: string;
  /** The passage the picture is of, as it went into the prompt. */
  passage: string;
  /** The people, places, things and groups in the picture, people first. */
  shown: Entry[];
  /** Where it happens, when the text names a place. */
  place?: Entry;
  /** Those of `shown` without a word of visual description: the picture service would make their look up. */
  undescribed: Entry[];
}

const SCENE_PASSAGE = 900;
const SCENE_ORDER: Record<EntryType, number> = { character: 0, place: 1, item: 2, faction: 3, event: 4, note: 5 };

/** The paragraphs of a chapter's prose with their places in the text; picture lines are left out. */
function paragraphs(body: string): { start: number; end: number; text: string }[] {
  const out: { start: number; end: number; text: string }[] = [];
  const text = proseOnly(body);
  for (const m of text.matchAll(/[^\n]+(?:\n(?!\s*\n)[^\n]*)*/g)) {
    if (m[0].trim()) out.push({ start: m.index, end: m.index + m[0].length, text: m[0].trim() });
  }
  return out;
}

/** One entry as the picture must show it: who or what it is, then its visual description in the look that applies. */
function sceneLine(e: Entry, ix: WorldIndex, when: ReturnType<WorldIndex['date']>): { line: string; described: boolean } {
  const look = when ? lookAt(e, when, ix) : undefined;
  const v = lookVisual(e, look);
  const seen = VISUAL_FIELDS[e.type].filter((f) => v[f.key]?.trim()).map((f) => `${f.label}: ${sentence(v[f.key]!)}`);
  const d = (k: string) => (typeof e.details?.[k] === 'string' ? (e.details[k] as string).trim() : '');
  let what = '';
  if (e.type === 'character') {
    const races = e.race?.split(',').map((r) => ix.resolve(r.trim())?.name ?? r.trim()).filter(Boolean).join(' and ') ?? '';
    what = [d('gender'), races, d('occupation')].filter(Boolean).join(' ');
  }
  const about = seen.length ? '' : e.summary ? ` ${sentence(e.summary)}` : '';
  const as = look ? ` As in "${look.name || look.id}"${look.reason?.trim() ? ` (${look.reason.trim().replace(/\.$/, '')})` : ''}.` : '';
  return { line: `${e.name}${what ? ` (${what})` : ''}.${about}${as}${seen.length ? ` ${seen.join(' ')}` : ''}`, described: seen.length > 0 };
}

/**
 * A text-to-image prompt for a picture of one moment in a chapter: the passage itself (the text chosen, else the
 * paragraph at `at`), then everyone and everything it names with their visual description, each as they look on the
 * chapter's date, and the place it happens in. A passage that names nobody (only "he" and "she") takes its people
 * from the nearest paragraph before it that names someone; a passage without a place takes the last place named
 * before it. The prompt tells the picture service to keep to these descriptions and add no one else. `leaveOut`: ids
 * of entries the text names but the picture does not show (someone only spoken or thought of, a place on a map).
 * `include`: ids of entries that are in the scene without being named there (the "she" of the passage). The app and
 * the AI tools both use it.
 */
export function scenePrompt(ix: WorldIndex, chapter: StoryChapter, at: { start: number; end?: number } = { start: 0 }, opts: { leaveOut?: readonly string[]; include?: readonly string[] } = {}): SceneBrief {
  const body = chapter.body;
  const paras = paragraphs(body);
  const from = Math.max(0, Math.min(at.start, body.length));
  const to = Math.max(from, Math.min(at.end ?? from, body.length));
  // The paragraph the caret is in; between paragraphs or on a picture line, the one before (else the first).
  let here = paras.findIndex((p) => from >= p.start && from <= p.end);
  if (here < 0) here = paras.reduce((best, p, i) => (p.end <= from ? i : best), paras.length ? 0 : -1);
  const chosen = to > from ? proseOnly(body).slice(from, to).trim() : '';
  const raw = chosen || (here >= 0 ? body.slice(paras[here]!.start, paras[here]!.end) : '');
  let passage = resolveLinks(raw, ix).replace(/\s+/g, ' ').trim();
  if (passage.length > SCENE_PASSAGE) passage = `${passage.slice(0, passage.lastIndexOf(' ', SCENE_PASSAGE))}…`;

  // A name that begins with "The" is often written with a small "the" inside a sentence ("the roof of the Patient
  // Kettle"): names are matched as written, so those are looked for here.
  const withArticle = ix.entries.flatMap((e) => [e.name, ...(e.aliases ?? [])].filter((n) => /^The\s+\S/.test(n)).map((n) => ({ id: e.id, re: new RegExp(`(?<![\\p{L}\\p{N}])the\\s+${n.replace(/^The\s+/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'gu') })));
  const namedIn = (text: string): Entry[] => {
    const found: { at: number; id: string }[] = [];
    for (const m of ix.mentions.find(text)) if (m.ids.length === 1) found.push({ at: m.start, id: m.ids[0]! });
    for (const { id, re } of withArticle) for (const m of text.matchAll(re)) found.push({ at: m.index, id });
    for (const l of bodyLinks(text)) {
      const e = ix.resolve(l.ref);
      if (e) found.push({ at: l.index, id: e.id });
    }
    const ids = [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.id))].filter((id) => !opts.leaveOut?.includes(id));
    return ids.map((id) => ix.byIdOf(id)).filter((e): e is Entry => !!e);
  };
  const shown = namedIn(raw).filter((e) => e.type !== 'event' && e.type !== 'note');
  for (const id of opts.include ?? []) {
    const e = ix.byIdOf(id);
    if (e && e.type !== 'event' && e.type !== 'note' && !shown.includes(e)) shown.push(e);
  }
  // What came before the passage, nearest first: the start of its own paragraph (when only part of it was chosen),
  // then the paragraphs before it.
  const earlier = [
    ...(chosen && here >= 0 && from > paras[here]!.start ? [body.slice(paras[here]!.start, from)] : []),
    ...paras.slice(0, Math.max(here, 0)).reverse().map((p) => body.slice(p.start, p.end)),
  ];
  // "He lifted the kettle": the people are whoever the nearest text before names.
  if (!shown.some((e) => e.type === 'character')) {
    for (const text of earlier.slice(0, 4)) {
      const people = namedIn(text).filter((e) => e.type === 'character');
      if (people.length) {
        shown.push(...people.filter((p) => !shown.includes(p)));
        break;
      }
    }
  }
  // Where it happens: a place the passage names, else the last one named before it in the chapter.
  let place = shown.find((e) => e.type === 'place');
  for (const text of earlier) {
    if (place) break;
    place = namedIn(text).reverse().find((e) => e.type === 'place');
  }
  if (place && !shown.includes(place)) shown.push(place);
  shown.sort((a, b) => SCENE_ORDER[a.type] - SCENE_ORDER[b.type]);

  const when = ix.date(chapterDate(chapter));
  const lines = new Map(shown.map((e) => [e.id, sceneLine(e, ix, when)]));
  const list = (type: EntryType): string[] => shown.filter((e) => e.type === type && e !== place).map((e) => `- ${lines.get(e.id)!.line}`);
  const people = list('character');
  const things = [...list('item'), ...list('faction'), ...list('place')];
  const date = showDate(chapterDate(chapter), ix);
  const parts = [
    passage ? `Book illustration of this moment in a story: "${passage}"` : `Book illustration for the chapter "${chapter.title}" of a story.`,
    people.length ? `The people in the picture, each drawn exactly as described here:\n${people.join('\n')}` : undefined,
    place ? `Where it happens: ${lines.get(place.id)!.line}` : undefined,
    things.length ? `Also in the picture, as described here:\n${things.join('\n')}` : undefined,
    `Setting: the world of ${ix.world.manifest.name}${date ? `, ${date}` : ''}.`,
    shown.length
      ? 'Keep everyone and everything as described above: the same species, age, build, face, colours and clothing. Add no other named characters and change no one into someone else.'
      : undefined,
    'One scene, no panels, no borders. No text, no captions, no watermark.',
  ];
  return {
    prompt: parts.filter(Boolean).join('\n'),
    passage,
    shown,
    ...(place ? { place } : {}),
    undescribed: shown.filter((e) => !lines.get(e.id)!.described),
  };
}
