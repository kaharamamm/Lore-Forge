/**
 * The user's own ready styles and book starts (main/own-presets.ts keeps them), cleaned when read and before saving:
 * anything broken or unknown in the file is left out, never an error.
 */
import { calendarProblems, ENTRY_TYPES, ICONS, type Calendar, type CustomField, type EntryType } from '@lore-forge/core';
import type { OwnPresets, OwnStart, OwnStyle } from './api.ts';

/** Plenty for anyone, and keeps a hand-edited file from growing the buttons row without end. */
export const MAX_ITEMS = 40;
const KINDS = new Set(['text', 'number', 'yes-no', 'choice']);

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Every item gets a name and an id of its own; empty and repeated ones are dropped. */
function ids<T extends { id: string; name: string }>(list: T[], prefix: string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of list) {
    if (!item.name) continue;
    let id = /^[\w-]{1,40}$/.test(item.id) ? item.id : '';
    for (let n = 1; !id || seen.has(id); n++) id = `${prefix}-${n}`;
    seen.add(id);
    out.push({ ...item, id });
    if (out.length === MAX_ITEMS) break;
  }
  return out;
}

function styles(v: unknown, prefix: string, maxText: number): OwnStyle[] {
  const list = Array.isArray(v) ? v : [];
  return ids(list.map((s) => ({ id: text(obj(s)['id'], 40), name: text(obj(s)['name'], 60), text: text(obj(s)['text'], maxText) })).filter((s) => s.text), prefix);
}

/** A calendar is kept only when it works as one (the same check World settings makes before saving). */
function calendar(v: unknown): Calendar | undefined {
  const c = obj(v);
  if (!Array.isArray(c['eras']) || !c['eras'].length || typeof c['defaultEra'] !== 'string') return undefined;
  try {
    const cal = JSON.parse(JSON.stringify(c)) as Calendar;
    return calendarProblems(cal).length ? undefined : cal;
  } catch {
    return undefined;
  }
}

function fields(v: unknown): Partial<Record<EntryType, CustomField[]>> | undefined {
  const all = obj(v);
  const out: Partial<Record<EntryType, CustomField[]>> = {};
  for (const type of ENTRY_TYPES) {
    const list = (Array.isArray(all[type]) ? (all[type] as unknown[]) : []).flatMap((f): CustomField[] => {
      const o = obj(f);
      const key = text(o['key'], 60);
      const name = text(o['name'], 60);
      const kind = o['kind'];
      if (!key || !name || typeof kind !== 'string' || !KINDS.has(kind)) return [];
      const choices = Array.isArray(o['choices']) ? o['choices'].map((c) => text(c, 60)).filter(Boolean) : [];
      if (kind === 'choice' && !choices.length) return [];
      return [{ key, name, kind: kind as CustomField['kind'], ...(kind === 'choice' ? { choices } : {}) }];
    });
    if (list.length) out[type] = list;
  }
  return Object.keys(out).length ? out : undefined;
}

function starts(v: unknown): OwnStart[] {
  const list = Array.isArray(v) ? v : [];
  return ids(list.map((s): OwnStart => {
    const o = obj(s);
    const cal = calendar(o['calendar']);
    const writingStyle = text(o['writingStyle'], 4000);
    const artStyle = text(o['artStyle'], 1000);
    const f = fields(o['fields']);
    const cover = obj(o['cover']);
    const color = typeof cover['color'] === 'string' && /^#[0-9a-f]{6}$/i.test(cover['color']) ? cover['color'] : '';
    const icon = typeof cover['icon'] === 'string' && (cover['icon'] === 'none' || cover['icon'] in ICONS) ? cover['icon'] : '';
    return {
      id: text(o['id'], 40), name: text(o['name'], 60),
      ...(cal ? { calendar: cal } : {}), ...(writingStyle ? { writingStyle } : {}), ...(artStyle ? { artStyle } : {}), ...(f ? { fields: f } : {}),
      ...(color && icon ? { cover: { color, icon } } : {}),
    };
  }), 'own-start');
}

/** What the file holds, cleaned: anything broken or unknown in it is left out, never an error. */
export function cleanOwnPresets(v: unknown): OwnPresets {
  const o = obj(v);
  return { writing: styles(o['writing'], 'own-writing', 4000), picture: styles(o['picture'], 'own-picture', 1000), starts: starts(o['starts']) };
}
