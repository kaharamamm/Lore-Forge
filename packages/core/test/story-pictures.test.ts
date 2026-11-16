import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeStory, captionPicture, chapterNames, chapterPictures, check, findAll, insertPicture, pictureLine, planRename, proseOnly, removePicture, scenePrompt, sentences,
  storyBook, toMarkdown, withArtStyle, wordCount, WorldIndex, type Block,
} from '@lore-forge/core';
import { world, type Draft } from './helpers.ts';

const PIC = '![The well at dawn](images/story/01-the-well/dawn.png)';

test('a picture line is a line of its own: caption and path; anything else is text', () => {
  const body = `Camel walked on.\n\n${PIC}\n\nThe sun rose.`;
  const [p, ...rest] = chapterPictures(body);
  assert.deepEqual(rest, []);
  assert.equal(body.slice(p!.start, p!.end), PIC);
  assert.equal(p!.caption, 'The well at dawn');
  assert.equal(p!.file, 'images/story/01-the-well/dawn.png');
  assert.equal(body.slice(p!.pathStart, p!.pathEnd), 'images/story/01-the-well/dawn.png');
  // No caption, spaces around the line, an encoded space and a leading ./ are all fine.
  assert.deepEqual(chapterPictures('  ![](./images/my%20map.png)  ').map((x) => [x.caption, x.file]), [['', 'images/my map.png']]);
  // Inside a sentence it is not a picture; neither is a line without a path.
  assert.deepEqual(chapterPictures('See ![x](a.png) here.'), []);
  assert.deepEqual(chapterPictures('![x]()'), []);
  assert.deepEqual(chapterPictures('No pictures at all.'), []);
});

test('pictureLine writes a line chapterPictures reads back, whatever the caption and file name', () => {
  for (const [file, caption] of [['images/story/a b/c (1).png', 'The [old] well\nat dawn'], ['images/story/çöl.png', ''], ['images\\story\\x.jpg', '  spaced  ']] as const) {
    const [p] = chapterPictures(pictureLine(file, caption));
    assert.equal(p?.file, file.replace(/\\/g, '/'));
    assert.equal(p?.caption, caption.replace(/\s+/g, ' ').replace(/[[\]]/g, '').trim());
  }
});

test('a picture goes in as a paragraph of its own, after the paragraph the caret is in', () => {
  const body = 'First paragraph\nstill the first.\n\nSecond paragraph.\n';
  const line = pictureLine('images/story/x.png', 'X');
  // The caret in the middle of the first paragraph: the picture follows that paragraph.
  const mid = insertPicture(body, 8, line);
  assert.equal(mid.body, `First paragraph\nstill the first.\n\n${line}\n\nSecond paragraph.\n`);
  assert.equal(mid.body.slice(0, mid.caret).endsWith(line), true);
  // At the very start of a paragraph: before it.
  assert.equal(insertPicture(body, body.indexOf('Second'), line).body, `First paragraph\nstill the first.\n\n${line}\n\nSecond paragraph.\n`);
  assert.equal(insertPicture(body, 0, line).body, `${line}\n\nFirst paragraph\nstill the first.\n\nSecond paragraph.\n`);
  // At the end, and in an empty chapter.
  assert.equal(insertPicture(body, body.length, line).body, `First paragraph\nstill the first.\n\nSecond paragraph.\n\n${line}\n`);
  assert.equal(insertPicture('', 0, line).body, `${line}\n`);
  // Taking it out again leaves the text as it was; a new caption changes only the line.
  const [p] = chapterPictures(mid.body);
  assert.equal(removePicture(mid.body, p!), body);
  assert.equal(chapterPictures(captionPicture(mid.body, p!, 'A new one'))[0]?.caption, 'A new one');
  assert.equal(captionPicture(mid.body, p!, 'A new one').replace(/!\[.*\n\n/, ''), body);
});

test('prose readers skip picture lines, and every place in the text keeps its number', () => {
  const body = `Camel walked on.\n\n${PIC}\n\nThe sun rose.`;
  const blank = proseOnly(body);
  assert.equal(blank.length, body.length);
  assert.equal(blank.indexOf('The sun rose.'), body.indexOf('The sun rose.'));
  assert.equal(blank.includes('well'), false);
  assert.equal(proseOnly('No pictures.'), 'No pictures.');
  assert.deepEqual(sentences(body).map((s) => [s.text, s.start]), [['Camel walked on.', 0], ['The sun rose.', body.indexOf('The sun rose.')]]);
  assert.equal(wordCount(body), 6);
});

const camel: Draft = { id: 'char-camel', type: 'character', name: 'Camel', born: '1998', status: 'alive' };
const well: Draft = { id: 'place-well', type: 'place', name: 'The Well', status: 'standing' };

test('a caption or a path never becomes a proposal, a cast member or a warning', () => {
  // "Queen Mara was born in 1200." would be proposed from prose; as a caption it is not. The Well is only in the caption and path.
  const w = world([camel, well], { story: `Camel walked on.\n\n![Queen Mara was born in 1200. The Well.](images/story/the-well/mara.png)\n\nCamel slept.` });
  assert.deepEqual(analyzeStory(w).proposals, []);
  assert.deepEqual([...chapterNames(w.story![0]!, new WorldIndex(w))], ['char-camel']);
  assert.deepEqual(check(w).filter((x) => x.offending.chapter), []);
});

test('replace and rename change a caption like any text, and leave the file path alone', () => {
  const body = `The well was dry.\n\n![The well](images/story/well/the-well.png)\n\nBack to the well.`;
  const found = findAll(body, 'well');
  assert.deepEqual(found.map((f) => body.slice(Math.max(0, f.start - 4), f.end)), ['The well', 'The well', 'the well']);
  assert.equal(found.some((f) => f.start > body.indexOf('](') && f.end < body.indexOf(')')), false);
  const w = world([{ ...well, name: 'Well' }], { story: `Well stood empty.\n\n![Well at dusk](images/story/Well/Well.png)\n\nThey left Well.` });
  const hits = planRename(w, 'place-well', 'Well', 'Cistern').filter((h) => h.owner.startsWith('story:'));
  assert.equal(hits.length, 3, 'two in the prose, one in the caption, none in the path');
});

test('Story Book: a picture line becomes a picture between its paragraphs, with or without a caption', () => {
  const doc = storyBook(world([camel], { story: `Camel walked on.\n${PIC}\nThe sun rose.\n\n![](images/story/x.png)\n\n- one\n- two` }), { appendix: false });
  const after = doc.blocks.slice(doc.blocks.findIndex((b) => b.kind === 'heading' && b.level === 1) + 1);
  const brief = (b: Block) => (b.kind === 'image' ? `image:${b.file}:${b.caption}:${b.illustration}` : b.kind === 'para' ? `para:${b.text}` : b.kind);
  assert.deepEqual(after.map(brief), [
    'para:Camel walked on.',
    'image:images/story/01-the-well/dawn.png:The well at dawn:true',
    'para:The sun rose.',
    'image:images/story/x.png::true',
    'list',
  ]);
  // The first paragraph still opens the chapter (drop cap), and the Markdown export keeps both pictures.
  assert.equal(after[0]?.kind === 'para' && after[0].dropCap, true);
  const md = toMarkdown(doc);
  assert.match(md, /!\[The well at dawn\]\(images\/story\/01-the-well\/dawn\.png\)\n\n\*The well at dawn\*/);
  assert.match(md, /!\[\]\(images\/story\/x\.png\)\n\n- one/);
  // A chapter that opens with a picture: the drop cap waits for the first paragraph.
  const opens = storyBook(world([], { story: `${PIC}\n\nThe sun rose.` }), { appendix: false }).blocks.filter((b) => b.kind === 'para' && b.dropCap);
  assert.equal(opens.length, 1);
});

// ---------------------------------------------------------------------------------- the scene prompt

const mrCamel: Draft = {
  id: 'char-mr-camel', type: 'character', name: 'Mr Camel', status: 'alive', race: 'Camel-folk', details: { gender: 'male', occupation: 'caravan master' },
  visual: { appearance: 'A tall camel-man with sandy fur and tired amber eyes', clothing: 'A patched blue travelling coat' },
  looks: [{ id: 'crowned', name: 'Crowned', reason: 'after the coronation', from: '520', visual: { clothing: 'A gold-trimmed robe and a thin crown' } }],
};
const pip: Draft = { id: 'char-pip', type: 'character', name: 'Pip', status: 'alive', summary: 'A fennec scout who talks too much.' };
const kettle: Draft = { id: 'place-kettle', type: 'place', name: 'The Patient Kettle', status: 'standing', visual: { architecture: 'A round clay teahouse with a copper roof' } };
const map: Draft = { id: 'item-map', type: 'item', name: 'The Humming Map', visual: { material: 'Vellum that hums when unrolled' } };
const story = [
  'Mr Camel pushed open the door of The Patient Kettle. Pip was already inside.',
  'He unrolled The Humming Map on the table and frowned at it.',
  'Outside, the wind rose.',
].join('\n\n');
const sceneWorld = (date?: string) => {
  const w = world([mrCamel, pip, kettle, map], { story, manifest: { name: 'Camelamamm', artStyle: 'warm painterly gouache' } });
  return { w, ix: new WorldIndex(w), ch: { ...w.story![0]!, ...(date ? { date } : {}) } };
};

test('scene prompt: the passage at the caret, with everyone and everything it names as described', () => {
  const { ix, ch } = sceneWorld();
  const s = scenePrompt(ix, ch, { start: 5 });
  assert.equal(s.passage, 'Mr Camel pushed open the door of The Patient Kettle. Pip was already inside.');
  assert.deepEqual(s.shown.map((e) => e.name), ['Mr Camel', 'Pip', 'The Patient Kettle']);
  assert.equal(s.place?.name, 'The Patient Kettle');
  assert.match(s.prompt, /^Book illustration of this moment in a story: "Mr Camel pushed open the door/);
  assert.match(s.prompt, /- Mr Camel \(male Camel-folk caravan master\)\. Appearance: A tall camel-man with sandy fur and tired amber eyes\. Clothing: A patched blue travelling coat\./);
  // Pip has no visual description: the summary stands in, and the brief says the service would make the look up.
  assert.match(s.prompt, /- Pip\. A fennec scout who talks too much\./);
  assert.deepEqual(s.undescribed.map((e) => e.name), ['Pip']);
  assert.match(s.prompt, /Where it happens: The Patient Kettle\. Architecture: A round clay teahouse with a copper roof\./);
  assert.match(s.prompt, /Setting: the world of Camelamamm\./);
  assert.match(s.prompt, /Keep everyone and everything as described above/);
  assert.match(s.prompt, /No text, no captions, no watermark\.$/);
  assert.match(withArtStyle(s.prompt, ix.world.manifest.artStyle), /Style: warm painterly gouache\.$/);
});

test('scene prompt: "he" takes the people of the paragraph before, and the place carries over', () => {
  const { ix, ch } = sceneWorld();
  const s = scenePrompt(ix, ch, { start: story.indexOf('He unrolled') + 3 });
  assert.equal(s.passage, 'He unrolled The Humming Map on the table and frowned at it.');
  assert.deepEqual(s.shown.map((e) => e.name), ['Mr Camel', 'Pip', 'The Patient Kettle', 'The Humming Map']);
  assert.match(s.prompt, /Also in the picture, as described here:\n- The Humming Map\. Material: Vellum that hums when unrolled\./);
  assert.match(s.prompt, /Where it happens: The Patient Kettle\./);
  // A paragraph that names no one and nothing still gets the place, and the nearest people.
  const wind = scenePrompt(ix, ch, { start: story.indexOf('Outside') });
  assert.equal(wind.place?.name, 'The Patient Kettle');
});

test('scene prompt: chosen text wins over the paragraph, and looks follow the chapter date', () => {
  const { ix, ch } = sceneWorld('525');
  const from = story.indexOf('Pip was');
  const s = scenePrompt(ix, ch, { start: from, end: from + 'Pip was already inside.'.length });
  assert.equal(s.passage, 'Pip was already inside.');
  assert.deepEqual(s.shown.map((e) => e.name), ['Pip', 'The Patient Kettle']);
  // In 525 Mr Camel wears the look that started in 520: its clothing replaces the default, the rest stays.
  const crowned = scenePrompt(ix, ch, { start: 0 });
  assert.match(crowned.prompt, /- Mr Camel \(male Camel-folk caravan master\)\. As in "Crowned" \(after the coronation\)\. Appearance: A tall camel-man with sandy fur and tired amber eyes\. Clothing: A gold-trimmed robe and a thin crown\./);
  assert.match(crowned.prompt, /Setting: the world of Camelamamm, 525 AS\./);
  // Before 520, and without a date, the default look.
  assert.match(scenePrompt(ix, { ...ch, date: '510' }, { start: 0 }).prompt, /Clothing: A patched blue travelling coat\./);
});

test('scene prompt: someone the text only speaks of can be left out, and the place is then looked for further back', () => {
  const body = 'Mr Camel walked into The Patient Kettle.\n\nPip waited there. She thought of The Humming Map, and of the tea at The Patient Kettle long ago.';
  const { w } = sceneWorld();
  const ix = new WorldIndex(w);
  const ch = { ...w.story![0]!, body };
  const at = { start: body.indexOf('Pip waited') };
  assert.deepEqual(scenePrompt(ix, ch, at).shown.map((e) => e.name), ['Pip', 'The Patient Kettle', 'The Humming Map']);
  const without = scenePrompt(ix, ch, at, { leaveOut: ['item-map'] });
  assert.deepEqual(without.shown.map((e) => e.name), ['Pip', 'The Patient Kettle']);
  assert.doesNotMatch(without.prompt, /Humming Map\. Material/);
  // Someone the passage only calls "she" can be put in: with her description, like the ones it names.
  const added = scenePrompt(ix, ch, at, { leaveOut: ['item-map'], include: ['char-mr-camel', 'char-pip', 'nobody'] });
  assert.deepEqual(added.shown.map((e) => e.name), ['Pip', 'Mr Camel', 'The Patient Kettle']);
  assert.match(added.prompt, /- Mr Camel \(male Camel-folk caravan master\)\. Appearance: A tall camel-man/);
  // Everything left out: the people and the place come from nowhere, and the prompt says so by listing none.
  const none = scenePrompt(ix, ch, at, { leaveOut: ['item-map', 'place-kettle', 'char-pip', 'char-mr-camel'] });
  assert.deepEqual(none.shown, []);
  assert.equal(none.place, undefined);
});

test('scene prompt: a name that starts with "The" is found when the sentence writes it with a small "the"', () => {
  const body = 'Mr Camel climbed to the roof of the Patient Kettle and unrolled the Humming  Map.\n\nHe waited.';
  const { w } = sceneWorld();
  const ix = new WorldIndex(w);
  const s = scenePrompt(ix, { ...w.story![0]!, body }, { start: 3 });
  assert.deepEqual(s.shown.map((e) => e.name), ['Mr Camel', 'The Patient Kettle', 'The Humming Map']);
  assert.equal(s.place?.name, 'The Patient Kettle');
  // Part of another word is no match, and the place carries over to the next paragraph.
  assert.deepEqual(scenePrompt(ix, { ...w.story![0]!, body: 'Mr Camel read the Humming Mapmaker book.' }, { start: 3 }).shown.map((e) => e.name), ['Mr Camel']);
  assert.equal(scenePrompt(ix, { ...w.story![0]!, body }, { start: body.indexOf('He waited') }).place?.name, 'The Patient Kettle');
});

test('scene prompt: the caret on a picture line or between paragraphs means the paragraph before; an empty chapter still asks for something', () => {
  const body = `Mr Camel waited.\n\n${PIC}\n\nPip ran.`;
  const { w } = sceneWorld();
  const ix = new WorldIndex(w);
  const ch = { ...w.story![0]!, body };
  assert.equal(scenePrompt(ix, ch, { start: body.indexOf('![') + 4 }).passage, 'Mr Camel waited.');
  assert.equal(scenePrompt(ix, ch, { start: body.length }).passage, 'Pip ran.');
  const empty = scenePrompt(ix, { ...ch, title: 'The Well', body: '' });
  assert.match(empty.prompt, /^Book illustration for the chapter "The Well" of a story\./);
  assert.deepEqual(empty.shown, []);
  assert.doesNotMatch(empty.prompt, /Keep everyone/);
});
