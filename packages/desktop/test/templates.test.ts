/** A new book's ready starts: every template gives a calendar that works and fields that load, in both languages. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarProblems, parseCustomFields } from '@lore-forge/core';
import { setLanguage } from '../src/shared/i18n.ts';
import { TR } from '../src/shared/locales/tr/index.ts';
import { bookTemplates, eraCode } from '../src/renderer/templates.ts';

test('era codes from era names', () => {
  assert.equal(eraCode('Second Age'), 'SA');
  assert.equal(eraCode('Age of Legends'), 'AL');
  assert.equal(eraCode('İkinci Çağ'), 'IC');
  assert.equal(eraCode('Efsaneler Çağı'), 'EC');
  assert.equal(eraCode('the 9th age'), 'T9A');
  assert.equal(eraCode('9 lives'), 'E9L');
});

for (const lang of ['en', 'tr'] as const) {
  test(`every template works (${lang})`, () => {
    setLanguage(lang, lang === 'tr' ? TR : null);
    try {
      const all = bookTemplates();
      assert.equal(all[0]!.id, 'blank');
      assert.equal(new Set(all.map((x) => x.id)).size, all.length);
      for (const tp of all) {
        if (tp.calendar) assert.deepEqual(calendarProblems(tp.calendar), [], `${tp.id}: the calendar works`);
        if (tp.id !== 'blank') assert.ok(tp.writingStyle && tp.artStyle && tp.cover, `${tp.id}: writing and picture style and a cover`);
        const issues: string[] = [];
        parseCustomFields(tp.fields, issues);
        assert.deepEqual(issues, [], `${tp.id}: the fields load`);
        for (const list of Object.values(tp.fields ?? {})) for (const f of list) assert.match(f.key, /^[a-z][A-Za-z0-9]*$/, `${tp.id}: ${f.key}`);
      }
      const game = all.find((x) => x.id === 'game')!;
      assert.deepEqual(Object.keys(game.fields!), ['character', 'item', 'place']);
      if (lang === 'tr') {
        assert.deepEqual(game.calendar!.eras.map((e) => [e.id, e.name]), [['EC', 'Efsaneler Çağı'], ['KC', 'Kahramanlar Çağı']]);
        assert.equal(game.fields!.character![2]!.key, 'canPuani');
        assert.equal(all.find((x) => x.id === 'mystery')!.calendar!.months![1]!.name, 'Şubat');
      } else {
        assert.deepEqual(game.fields!.character!.map((f) => f.key), ['level', 'class', 'hitPoints']);
        assert.equal(all.find((x) => x.id === 'mystery')!.calendar!.months!.reduce((n, m) => n + m.days, 0), 365);
      }
    } finally {
      setLanguage('en', null);
    }
  });
}

test("the user's own styles and starts are cleaned: broken parts are left out, each gets a name and an id of its own", async () => {
  const { cleanOwnPresets, MAX_ITEMS } = await import('../src/shared/own-presets.ts');
  const { ownTemplate } = await import('../src/renderer/templates.ts');
  setLanguage('en', null);
  const fantasy = bookTemplates().find((x) => x.id === 'fantasy')!;
  const clean = cleanOwnPresets({
    writing: [{ id: 'mine', name: ' Wry ', text: 'Short, wry sentences.' }, { id: 'mine', name: 'Again', text: 'Same id, gets a new one.' }, { name: 'No text', text: '  ' }, { name: '', text: 'No name' }, 'junk'],
    picture: Array.from({ length: MAX_ITEMS + 5 }, (_, i) => ({ name: `P${i}`, text: `style ${i}` })),
    starts: [
      { name: 'Whole', calendar: fantasy.calendar, writingStyle: 'Epic', artStyle: 'Painterly', fields: { character: [{ key: 'level', name: 'Level', kind: 'number' }, { key: 'x', name: 'X', kind: 'choice' }, { key: 'y', name: 'Y', kind: 'colour' }] }, cover: { color: '#7a2e2e', icon: 'dragon-head' } },
      { name: 'Broken', calendar: { eras: [{ id: 'A', name: 'A', start: 10, end: 1 }], defaultEra: 'A' }, cover: { color: 'red', icon: 'not-an-icon' } },
    ],
  });
  assert.deepEqual(clean.writing.map((w) => [w.id, w.name]), [['mine', 'Wry'], ['own-writing-1', 'Again']]);
  assert.equal(clean.picture.length, MAX_ITEMS);
  const [whole, broken] = clean.starts;
  assert.deepEqual(whole!.fields, { character: [{ key: 'level', name: 'Level', kind: 'number' }] }, 'a choice without choices and an unknown kind are dropped');
  assert.deepEqual(whole!.cover, { color: '#7a2e2e', icon: 'dragon-head' });
  assert.ok(whole!.calendar);
  assert.deepEqual(broken, { id: 'own-start-2', name: 'Broken' }, 'a calendar that does not work and a broken cover are dropped');
  assert.deepEqual(cleanOwnPresets(null), { writing: [], picture: [], starts: [] });
  // New book shows a saved start with what it brings, and it loads like a ready one.
  const tp = ownTemplate(whole!);
  assert.equal(tp.own, true);
  assert.equal(tp.about, 'Your start: its calendar, its writing style, its picture style, its own fields, its cover colour and emblem.');
  assert.equal(ownTemplate(broken!).about, 'Your start, with nothing set.');
});
