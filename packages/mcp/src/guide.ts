/**
 * What the assistant reads: the short server instructions, the full playbook and format guide (lore_forge_guide), and
 * the write_story prompt. The field and rule lists are built from the core tables, so they always match the app.
 */
import {
  builtinRules, DATE_FORMATS_HINT, DETAIL_FIELDS, ENTRY_TYPES, IMAGE_VIEWS, LIFECYCLE, RELATION_KINDS, TYPE_SINGULAR, VISUAL_FIELDS,
  type EntryType,
} from '@lore-forge/core';

export const INSTRUCTIONS = `Lore-Forge is the user's desktop app for game worlds and stories. When the user asks you to write a story, build a world, invent lore, characters or a game setting, make it in Lore-Forge with these tools (it appears on their Lore-Forge shelf, live if the app is open), not only in the chat.
Start with lore_forge_guide once: it has the step-by-step playbook, how to write well, and every field name. Then: create_book, save_entries (characters, places, factions, items, events, notes), link_entries (relationships), chapter_brief then write_chapter (the story, chapter by chapter; edit_chapter changes part of one), check_book (fix every contradiction it finds), create_image (cover and main pictures, when pictures are set up), illustrate_chapter (a picture inside a chapter, when the user wants an illustrated story). For an existing book use list_books and get_book first.`;

const TYPE_FIELDS: Record<EntryType, string> = {
  character: 'race (free text: human, camel-folk, elf...), born, died (dates), locations (list of {place, from, to})',
  place: 'founded, destroyed (dates), partOf (the larger place it is in)',
  faction: 'founded, dissolved (dates)',
  item: 'created, destroyed (dates)',
  event: 'date, end (dates), place (where), participants (list of {id: name or id, role}), actions (list of {actor, verb, target}: "Samira arrested Malquor" = {actor: "Samira", verb: "arrested", target: "Malquor"}; the verb is past tense)',
  note: 'date (when it is set, optional)',
};

function typeSection(t: EntryType): string {
  const life = LIFECYCLE[t];
  const details = DETAIL_FIELDS[t].map((f) => {
    const what = f.kind === 'ref' ? ` (one ${f.to?.map((x) => TYPE_SINGULAR[x].toLowerCase()).join(' or ')})` : f.kind === 'refs' ? ` (list of ${f.to?.map((x) => TYPE_SINGULAR[x].toLowerCase()).join('/')}s)` : f.kind === 'list' ? ' (list)' : f.kind === 'long' ? ' (a few sentences)' : '';
    return `${f.key}${what}`;
  });
  const visual = VISUAL_FIELDS[t].map((v) => `${v.key} (${v.hint})`);
  return [
    `### ${t}`,
    life ? `- status: ${life.statuses.map((s) => s.value).join(' | ')}${life.endField ? ` (with ${life.endField} when ${life.ended.join('/')})` : ''}` : '',
    `- ${TYPE_FIELDS[t]}`,
    details.length ? `- details: ${details.join(', ')}` : '',
    visual.length ? `- visual: ${visual.join('; ')}` : '',
    `- picture views: ${IMAGE_VIEWS[t].join(', ')}`,
  ].filter(Boolean).join('\n');
}

export function guide(): string {
  const relations = RELATION_KINDS.map((k) => `- ${k.type}: ${k.from.join('/')} → ${k.to.join('/')}${k.symmetric ? ' (both ways)' : `; shown on the other side as "${k.inverse}"`}`).join('\n');
  const rules = builtinRules.map((r) => `- ${r.id} (${r.severity}): ${r.title}`).join('\n');
  return `# Lore-Forge guide for assistants

Lore-Forge keeps each world as a **book**: its entries (characters, places, factions, items, events, notes), the relationships between them, a story written chapter by chapter, pictures, and a Story Book that prints like a real book. Everything you write appears in the user's Lore-Forge app.

## Playbook: "Write me a story about ..."
Build the whole thing in Lore-Forge; do not only answer in chat. Do not stop to ask questions the user did not leave open: choose sensibly and say what you chose at the end.
1. Plan: premise, tone, audience, the main cast (3–8 characters), places, factions, important items, the key events in order, and the chapters (default 4–6 chapters of about 800–1,500 words, unless the user asked otherwise). Choose one art style line for every picture (e.g. "painterly fantasy concept art, warm desert light, soft brush strokes") and the book's writing style: point of view, tense, tone, audience, and what to avoid (e.g. "Third person, past tense. Warm and wry; short sentences; for readers of ten and up.").
2. create_book: name, a one-line description, artStyle, writingStyle, a calendar whose eras fit the world (dates without an era code use the default era), cover colours and an emblem, and book details (title, author if known, dedication, epigraph).
3. save_entries, several per call: every main character with status, born (and died if dead), race, gender, title, occupation, personality, goals, skills, home, affiliations, possessions, a visual description, a one-line summary and a short body; places (kind, founded, ruler, features, visual); factions (kind, leader, headquarters, ideology, allies, enemies); items (kind, origin, owners, powers, visual); events (date, place, participants, actions, causes, outcome); notes for lore, songs, legends. Refer to other entries by name; Lore-Forge links them (entries of the same call can refer to each other).
4. link_entries: family (parent-of, spouse-of, sibling-of), bonds (friend-of, mentor-of, ally-of, enemy-of), power (member-of, leader-of, serves, rules), possessions (owns, wields, made), places (lives-in, located-in, part-of), story (killed, involved-in, caused). Write each link once, from the entry it is about.
5. For each chapter in order: chapter_brief first (with the chapter's title and date): it gives the book's writing style, the story so far with the end of the chapter before, and on that date who is alive, how old, where they live and how they look, the places gone or not there yet, and the events already done or still to come. Then write_chapter, following the writing style and "Writing well" below. Use the exact names of entries in the prose: they become links, and the story is checked against the entries. Keep ages, deaths, dates and places consistent; give a chapter a date when the story has a clear time. Stories read best in plain Markdown paragraphs; no chapter title inside the text. Read each chapter once more against the brief before the next. To change part of a chapter later, edit_chapter changes only that part.
6. Each write_chapter answer lists proposals: names and facts the text mentions that the world does not have yet. Add the ones that matter (story_proposals with accept, or save_entries with more detail) and ignore the rest.
7. check_book: fix every error and warning by changing the entry or the chapter. Only when a contradiction is on purpose (a ghost, a liar, a resurrection), mark_intended with a short note.
8. Pictures, when the user has set them up (create_image tells you if not): the cover ("cover"), each main character (view three-quarter), the main places (establishing), key items (front) and big events (scene). Fill the visual fields first: the picture prompt is built from them and the book's artStyle. When the user asks for an illustrated story (or pictures in the chapters), add one with illustrate_chapter at the moments worth seeing, one or two a chapter, not more. If pictures are not set up, tell the user once how to turn them on, and finish everything else.
9. update_book with the Story Book details you have not set yet. export_book only if the user wants a PDF or Word file.
10. Finish with a short summary: the book name, what is in it, and that it is on their Lore-Forge shelf.

To continue or change an existing book: list_books, get_book, get_entry or read_story first, then the same tools. A read-only book (the sample that comes with the app) must be copied with duplicate_book first.

## Writing well
The writing style in get_book (writingStyle) and chapter_brief comes first: point of view, tense, tone and audience as it says. Then:
- Write scenes, not summaries: people doing and saying things in a place, with details only this world has (its food, tools, weather, money, songs), not general atmosphere.
- Give each character a want, and dialogue that does work: it hides, argues, jokes or reveals. Each voice sounds like its speaker.
- Plain, exact verbs; vary the length of sentences; few adverbs and stacked adjectives.
- No stock phrases: "a testament to", "a tapestry of", "delve into", "little did they know", "a symphony of", "the air was thick with", "barely above a whisper", "couldn't help but", "sent shivers down her spine", "a wave of relief", "something shifted", "a beacon of hope", "in a world where". No "It wasn't just X. It was Y." turns. Few dashes, and no asides between two dashes.
- Do not explain what a scene already showed, and do not end a chapter on a moral or a summary: end on an action, an image or a line of dialogue.
This goes for everything you write in the book: chapters, summaries, descriptions and notes. check_book notes stock phrasing (ai-phrasing) wherever it is: rewrite those sentences rather than marking them intended.

## Entry fields
Every entry: name, aliases (list), pronunciation (how an invented name is said: syllables with hyphens, the stressed one in capitals, "KAM-eh-la-mam"; Lore-Forge's voices read the name that way), summary (one or two lines; shown on cards), body (Markdown text), relations (list of {type, target, from, to, note}; link_entries is easier), visual (map of the keys below; this is the Default look), looks (other looks over time, see Looks), chapter and bookOrder (where an event or note goes in a Story Book without chapters).
A book can have fields of its own per entry type, such as HP and Strength for characters or Damage and Rarity for items, for games (get_book lists them; update_book with fields adds them: each has a name and a kind, text, number, yes-no or choice with its choices). An entry keeps their values in fields: {"hp": 30, "playable": true, "rarity": "rare"}: numbers as numbers, yes-no as true or false, a choice as one of its choices. They go into the World Codex and into game data.
Dates are text: ${DATE_FORMATS_HINT}. Era codes come from the book's calendar ("476", "~1200", "12.03.512", "3 BW").

${ENTRY_TYPES.map(typeSection).join('\n\n')}

## Relationship types
Any kebab-case type works; these are understood (and checked to fit the two entry types):
${relations}

## Calendar
A calendar has eras: {id: short code like "CR", name, start: the absolute year its year 1 falls on, end?, color?}, a defaultEra (used by dates without a code), optional months [{name, days}] (default 12 months of 30 days) and approxYears (how far "~" widens a date, default 5). One era is fine for most stories.

## Looks
When an entry's appearance changes for good or for a while (a war wound, a coronation, new clothes, old age), add a look instead of rewriting visual: visual stays the Default look. A look is {name, reason (why it looks different), from and to (dates), era (an era code), after or before (an event or another dated entry, by name), visual (only the fields that change)}. Give it one kind of time: between dates, in an era, after an event or before one. A look after an event starts once the event is over, and one before an event ends as it begins, so the event itself shows the look the entry had going in. On a date, the newest look that covers it applies, else the Default look.
save_entries matches looks one by one, by id or else by name: give only the looks and the fields that change; looks you leave out stay. {id, remove: true} removes a look, and its pictures and 3D models go back to the Default look.
look_at tells how entries look on a date (without entry: everyone who is not in their Default look then). create_image and add_image take look to make or attach a picture of the entry in that look; it is kept with that look.

## Chapters
write_chapter takes a title, the text, and optionally date, pov (whose point of view the chapter is told from: a character's name or id), status (idea, draft, revised or done) and summary (what happens in it, in a line or two). The user's planning board in the Story view shows each chapter as a card with these, and which characters are in which chapter. When the user asks for an outline or a plan first, write each chapter with its summary, pov and status "idea" and empty text; write the text later with the same title.

## Maps
A book can have maps: pictures of the world (or of one city or region) with places pinned on them. save_map adds one from a picture: a file, a web address, a data: URL, or a picture the book already has (create_image can draw one: a place with view "map"). Give place for a map of one place; its pin on the other maps then opens it. get_map shows you the picture with the pins and the places not on it yet. A place's pins are [{map, x, y}], x and y in percent of the picture from its left and top edges: look at the map first and put each place where the picture shows it (a city on the coast on the coast). save_entries matches pins by map, so pins on other maps stay; {map, remove: true} takes a place off a map.

## What check_book checks
${rules}
- story-contradiction (warning): a sentence in the story disagrees with an entry (a date, place, status or title).

## Pictures
create_image makes a picture with the user's own image service and attaches it: to an entry (its card shows it) or to the book cover. Its prompt is built from the entry's visual description and summary plus the book's artStyle; pass prompt to write it yourself. add_image attaches a picture you already have (a file path, a web address or a data: URL). Both take look for a picture of the entry in one of its looks.

illustrate_chapter puts a picture into a chapter's text, the way a printed book has pictures: between two paragraphs, as wide as the text, with an optional caption. Give after (a few words copied from the paragraph it follows; none for a picture that opens the chapter). The picture is drawn from that paragraph: its prompt holds the passage, the visual description of everyone and everything it names as they look on the chapter's date, the place it happens in and the book's artStyle. The picture can only follow what the entries say: a character or place without visual fields is made up by the image service and looks different in every picture, so fill appearance, clothing and the other visual fields first. The answer names who the picture shows and who had no description. Check that list against the scene: add who is there without being named (the "she" of the paragraph) in its "with" list, and take out who is only spoken of in its "without" list.
In a chapter's text the picture is a line of its own, \`![caption](images/story/...)\`. When you change a chapter with write_chapter or edit_chapter, keep these lines as they are, where they are; to remove a picture, remove its line. The story checks, the proposals and the word count leave these lines out.`;
}

export function writeStoryPrompt(a: { idea: string; chapters?: string; audience?: string; style?: string }): string {
  return `Write a complete story in Lore-Forge: ${a.idea.trim()}
${a.chapters ? `Chapters: ${a.chapters}.\n` : ''}${a.audience ? `Audience: ${a.audience}.\n` : ''}${a.style ? `Picture style: ${a.style}.\n` : ''}
Follow the Lore-Forge playbook (call lore_forge_guide first): create the book, fill in the characters, places, factions, items, events and notes with their details and visual descriptions, link their relationships, write every chapter with write_chapter, add the entries the chapters propose, run check_book and fix everything it reports, then make the cover and the main pictures with create_image if pictures are set up. Do not stop half-way to ask me; make sensible choices and tell me at the end what you made.`;
}
