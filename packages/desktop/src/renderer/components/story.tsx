import { Fragment } from 'preact';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { BookLang } from './cover.tsx';
import {
  captionPicture, chapterDate, chapterPictures, ENTRY_TYPES, entryIcon, guessEntry, insertPicture, pictureLine, removePicture, sentences, type Guess, relationLabel, TYPE_ICON, TYPE_SINGULAR, wordCount, WorldIndex,
  type Entry, type EntryType, type Proposal, type ProposalFields, type SourceSpan, type StoryAnalysis, type StoryChapter, type Warning, type World,
} from '@lore-forge/core';
import { ChapterPictureDialog, ChapterPictures } from './chapter-picture.tsx';
import { Icon } from './icon.tsx';
import { Select } from './select.tsx';
import { kindOf } from './severity.tsx';
import { EntryLabel, TypeBadge } from './type.tsx';
import { ProseEditor, type SpanMark, type TextPick } from './prose.tsx';
import { addVoicesHint, useReadAloud } from './read-aloud.tsx';
import { readParts, readRange } from '../reading.ts';
import { worldIndex } from '../hooks.ts';
import type { Spelling } from '../../shared/api.ts';
import { lower, num, t, tj, tm, tx } from '../i18n.tsx';

export interface StoryActions {
  onChange: (ch: StoryChapter) => void;
  onOpen: (id: string) => void;
  /** Create the entry (or apply the update) this proposal describes, possibly edited first. */
  onAdd: (p: Proposal) => void;
  onMerge: (p: Proposal, entryId: string) => void;
  onIgnore: (ps: Proposal[]) => void;
  onRestore: (key: string) => void;
  onJump: (span: SourceSpan) => void;
  /** Search the world's entries for a text. */
  onSearch: (text: string) => void;
}

// ------------------------------------------------------------------------------------------ chapters

/** Words per chapter, counted once per chapter version: typing in one chapter does not count the others again. */
const counted = new WeakMap<StoryChapter, number>();
export const wordsOf = (c: StoryChapter): number => {
  let n = counted.get(c);
  if (n === undefined) counted.set(c, (n = wordCount(c.body)));
  return n;
};

export function ChapterList({ chapters, current, warnings, board, onBoard, onSelect, onCreate, onImport, onMove, onDelete }: {
  chapters: readonly StoryChapter[];
  current: string | null;
  warnings: readonly Warning[];
  /** The planning board is showing in place of the chapter. */
  board: boolean;
  onBoard: (on: boolean) => void;
  onSelect: (file: string) => void;
  onCreate: () => void;
  /** Bring in a manuscript (Word, Markdown or text): its chapters go after these. */
  onImport: () => void;
  onMove: (file: string, step: -1 | 1) => void;
  onDelete: (file: string) => void;
}) {
  const total = chapters.reduce((n, c) => n + wordsOf(c), 0);
  return (
    <aside class="sidebar story-chapters" aria-labelledby="chapters-title">
      <div class="pane-head">
        <h2 id="chapters-title"><Icon name="scroll-quill" /> {t('Chapters')}</h2>
        <button type="button" class="small chapters-import" onClick={onImport} title={t('Import a manuscript (Word, Markdown or plain text): its chapters go after these')}><Icon name="box-unpacking" /> {t('Import…')}</button>
      </div>
      <div class="segmented story-modes" role="group" aria-label={t('Story view')}>
        <button type="button" class="small" aria-pressed={!board} onClick={() => onBoard(false)} title={t('Write the chapter chosen below')}><Icon name="feather" /> {t('Write')}</button>
        <button type="button" class="small story-board-tab" aria-pressed={board} onClick={() => onBoard(true)} title={t('Planning board: every chapter as a card, and who is in which chapter')}><Icon name="files" /> {t('Board')}</button>
      </div>
      <p class="muted small">{chapters.length === 1 ? t('{n} chapter · {words} words', { n: chapters.length, words: num(total) }) : t('{n} chapters · {words} words', { n: chapters.length, words: num(total) })}</p>
      <ol class="chapter-list">
        {chapters.map((c, i) => {
          const n = warnings.filter((w) => !w.intended && w.offending.chapter === c.file).length;
          const open = !board && c.file === current;
          return (
            <li key={c.file} class={`chapter-row${open ? ' is-current' : ''}`}>
              <button type="button" class="chapter-link" aria-current={open ? 'page' : undefined} onClick={() => onSelect(c.file)}>
                <span class="chapter-n">{i + 1}</span>
                <span class="chapter-name">{c.title || t('Untitled')}</span>
                {n > 0 && <span class="count count-warning" title={n === 1 ? t('{n} warning', { n }) : t('{n} warnings', { n })}><Icon name="hazard-sign" /> {n}</span>}
              </button>
              {open && (
                <span class="chapter-tools">
                  <span class="chapter-move" role="group" aria-label={t('Move chapter')}>
                    <button type="button" class="ghost small icon-only" disabled={i === 0} onClick={() => onMove(c.file, -1)} aria-label={t('Move chapter up')} title={t('Move up')}><Icon class="arrow-up" name="plain-arrow" /></button>
                    <button type="button" class="ghost small icon-only" disabled={i === chapters.length - 1} onClick={() => onMove(c.file, 1)} aria-label={t('Move chapter down')} title={t('Move down')}><Icon name="plain-arrow" /></button>
                  </span>
                  <button type="button" class="ghost small icon-only chapter-delete" onClick={() => onDelete(c.file)} aria-label={t('Delete chapter')} title={t('Delete chapter')}><Icon name="trash-can" /></button>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" class="chapters-new" onClick={onCreate}><Icon name="feather" /> {t('New chapter')}</button>
    </aside>
  );
}

// ------------------------------------------------------------------------------------------- the view

/** The text chosen in the chapter, whole (the pick chip keeps one short line of it). */
function chosenText(): string | undefined {
  const el = document.getElementById('story-text') as HTMLTextAreaElement | null;
  return el && el.selectionEnd > el.selectionStart ? el.value.slice(el.selectionStart, el.selectionEnd) : undefined;
}

export function StoryView({ world, chapter, analysis, warnings, reveal, actions, onCreate, onImport, onAsk, onReplace }: {
  /** Ask AI about this chapter, or the part of it chosen. */
  onAsk: (quote?: string) => void;
  /** Find and replace in every chapter (Ctrl+Shift+H). */
  onReplace: () => void;
  /** Bring in a manuscript written elsewhere. */
  onImport: () => void;
  world: World;
  chapter: StoryChapter | undefined;
  analysis: StoryAnalysis;
  /** All current warnings; the ones on this chapter's sentences are underlined. */
  warnings: readonly Warning[];
  reveal?: { start: number; end: number; n: number };
  actions: StoryActions;
  onCreate: () => void;
}) {
  const bookLang = useContext(BookLang);
  const [pick, setPick] = useState<TextPick | null>(null);
  const [manual, setManual] = useState<{ p: Proposal; mode: 'edit' | 'merge' } | null>(null);
  // A picture being added: where the caret was (or what was chosen) when Picture… was pressed.
  const [picturing, setPicturing] = useState<{ start: number; end: number } | null>(null);
  const pictures = useMemo(() => chapterPictures(chapter?.body ?? ''), [chapter?.body]);
  // The spelling of the word under a right-click, for the menu (main/spelling.ts sends it just after the menu opens):
  // only an answer that came after this menu opened is for it.
  const [spelt, setSpelt] = useState<{ s: Spelling | null; at: number } | null>(null);
  const pickedAt = useRef(0);
  useEffect(() => window.lore.onSpelling((s) => setSpelt({ s, at: performance.now() })), []);
  const spelling = pick?.how === 'menu' && spelt && spelt.at >= pickedAt.current ? spelt.s : null;
  const guess = useMemo(() => {
    if (!pick || !chapter || pick.passage) return undefined;
    const s = sentences(chapter.body).find((x) => x.start <= pick.start && x.start + x.text.length >= pick.end);
    return guessEntry(world, pick.text, s?.text ?? pick.text);
  }, [pick?.start, pick?.end, pick?.text, world]);
  // Read aloud: from the caret (or the part chosen) to the end; it stops when the chapter or its text changes. Names
  // with a pronunciation are said the way it is written.
  const names = useMemo(() => world.entries.filter((e) => e.pronunciation?.trim() && e.name.trim()).map((e) => ({ name: e.name, say: e.pronunciation! })), [world.entries]);
  const reader = useReadAloud(chapter ? `${chapter.file}\n${chapter.body}` : '', names);
  const startReading = (): void => {
    if (!chapter) return;
    const box = document.getElementById('story-text') as HTMLTextAreaElement | null;
    const { from, to } = readRange(chapter.body, box?.selectionStart ?? 0, box?.selectionEnd ?? 0);
    const ix = worldIndex(world);
    reader.start(readParts(chapter.body, from, to, (ref) => ix.resolve(ref)?.name ?? ref), chapter.body);
  };
  // The sentence being read stays in view.
  useEffect(() => {
    if (!reader.part) return;
    requestAnimationFrame(() => {
      const box = document.getElementById('story-text');
      const line = document.querySelector<HTMLElement>('.story-write .prose-mirror .reading-line');
      if (!box || !line) return;
      const top = line.offsetTop;
      if (top < box.scrollTop + 24 || top + line.offsetHeight > box.scrollTop + box.clientHeight - 24) box.scrollTop = Math.max(0, top - box.clientHeight / 3);
    });
  }, [reader.part?.start]);
  const onPick = (pk: TextPick | null) => {
    if (pk?.how === 'menu') pickedAt.current = performance.now();
    if (!pk || pk.how !== 'quick' || !chapter) return setPick(pk);
    // Ctrl+Shift+A: add the selection straight away with the guessed type, or offer to open what is already there.
    const s = sentences(chapter.body).find((x) => x.start <= pk.start && x.start + x.text.length >= pk.end);
    const g = guessEntry(world, pk.text, s?.text ?? pk.text);
    if (!g) return setPick(null);
    if (g.existing) return setPick({ ...pk, how: 'select' });
    setPick(null);
    const span: SourceSpan = s ? { chapter: chapter.file, start: s.start, end: s.start + s.text.length, quote: s.text } : { chapter: chapter.file, start: pk.start, end: pk.end, quote: pk.text };
    actions.onAdd({ key: `pick:${chapter.file}:${pk.start}`, kind: 'create', entryType: g.type, name: g.name, fields: {}, sourceSpan: span, confidence: g.confidence, pattern: 'picked' });
  };
  if (!chapter) {
    return (
      <div class="empty-state">
        <Icon class="empty-icon" name="feather" />
        <p>{t('Write the whole story here, chapter by chapter. Names you use are linked to your entries, new people, places and events are offered as proposals, and contradictions are flagged as you type.')}</p>
        <div class="row-actions story-start">
          <button type="button" class="primary" onClick={onCreate}>{t('Start the first chapter')}</button>
          <button type="button" class="story-import" onClick={onImport} title={t('Word, Markdown or plain text, split into chapters at its chapter headings')}><Icon name="box-unpacking" /> {t('Import a manuscript…')}</button>
        </div>
      </div>
    );
  }
  const marks: SpanMark[] = [];
  for (const w of warnings) {
    for (const f of [w.offending, w.conflicting]) {
      if (f?.chapter === chapter.file && f.span) marks.push({ start: f.span[0], end: f.span[1], cls: `warn-line warn-${kindOf(w)}`, title: kindOf(w) === 'error' ? t('Error') : kindOf(w) === 'intended' ? t('Intended') : kindOf(w) === 'info' ? t('Info') : t('Warning'), detail: tm(w.message) });
    }
  }
  if (reader.part) marks.push({ start: reader.part.start, end: reader.part.end, cls: 'reading-line', title: '' });
  // A picture is one line of the text: it is set apart there, and says what it is when pointed at.
  for (const p of pictures) marks.push({ start: p.start, end: p.end, cls: 'picture-line', title: t('Picture'), detail: p.caption || t('No caption') });
  const openPicture = (): void => {
    const box = document.getElementById('story-text') as HTMLTextAreaElement | null;
    setPick(null);
    setPicturing({ start: box?.selectionStart ?? chapter.body.length, end: box?.selectionEnd ?? chapter.body.length });
  };
  /** The picture goes in as a paragraph of its own, and its line is shown. */
  const placePicture = (file: string, caption: string): void => {
    const line = pictureLine(file, caption);
    const placed = insertPicture(chapter.body, picturing?.end ?? chapter.body.length, line);
    setPicturing(null);
    actions.onChange({ ...chapter, body: placed.body });
    actions.onJump({ chapter: chapter.file, start: placed.caret - line.length, end: placed.caret, quote: line });
  };
  const words = wordsOf(chapter);
  /** A spelling suggestion takes the place of the misspelled word in the picked text, and the caret goes after it. */
  const fixSpelling = (pk: TextPick, word: string, to: string): void => {
    const body = chapter.body;
    const i = body.indexOf(word, pk.start);
    setPick(null);
    if (i < 0 || i + word.length > pk.end) return;
    actions.onChange({ ...chapter, body: body.slice(0, i) + to + body.slice(i + word.length) });
    requestAnimationFrame(() => {
      const box = document.getElementById('story-text') as HTMLTextAreaElement | null;
      box?.focus();
      box?.setSelectionRange(i + to.length, i + to.length);
    });
  };
  const pickProposal = (pk: TextPick, g: Guess, type: EntryType): Proposal => {
    const s = sentences(chapter.body).find((x) => x.start <= pk.start && x.start + x.text.length >= pk.end);
    const span: SourceSpan = s ? { chapter: chapter.file, start: s.start, end: s.start + s.text.length, quote: s.text } : { chapter: chapter.file, start: pk.start, end: pk.end, quote: pk.text };
    const name = type === g.type ? g.name : /^the\s/i.test(pk.text) ? `The ${pk.text.slice(4)}` : pk.text;
    return { key: `pick:${chapter.file}:${pk.start}:${type}`, kind: 'create', entryType: type, name, fields: {}, sourceSpan: span, confidence: g.confidence, pattern: 'picked' };
  };
  return (
    <div class="story">
      <section class="story-write" aria-label={t('Manuscript')}>
        <div class="story-head">
          <input class="story-title" lang={bookLang} aria-label={t('Chapter title')} value={chapter.title} placeholder={t('Chapter title')} onInput={(e) => actions.onChange({ ...chapter, title: e.currentTarget.value })} />
          <label class="story-date">
            <span>{t('Date')}</span>
            <input value={chapter.date ?? ''} placeholder={chapterDate(chapter) ?? t('e.g. 1872 OK')} onInput={(e) => { const v = e.currentTarget.value; const { date: _d, ...rest } = chapter; actions.onChange(v.trim() ? { ...rest, date: v } : rest); }} />
          </label>
          <span class="muted small story-count" role="status">{words === 1 ? t('{n} word', { n: num(words) }) : t('{n} words', { n: num(words) })}</span>
          <div class="story-tools">
            <button type="button" class="ghost small story-replace" onClick={onReplace} title={t('Find a word or phrase in every chapter and replace it (Ctrl+Shift+H)')}><Icon name="magnifying-glass" /> {t('Replace…')}</button>
            <button type="button" class="ghost small story-ask" onClick={() => onAsk(chosenText())} title={t('Ask AI about this chapter, or about the text you chose in it')}><Icon name="magic-lamp" /> {t('Ask AI')}</button>
            <button type="button" class="ghost small story-picture-add" onClick={openPicture} title={t('Put a picture into the chapter where the caret is: a file of your own, or one the AI draws from this part of the story')}><Icon name="photo-camera" /> {t('Picture…')}</button>
            <button type="button" class="ghost small story-read" aria-pressed={!!reader.part} disabled={!reader.available && !reader.part} onClick={() => (reader.part ? reader.stop() : startReading())}
              title={reader.available ? t('Read this chapter aloud from the caret, or the part you chose. The voices work without the internet.') : `${t('This computer has no voices for reading aloud.')} ${addVoicesHint()}`}>
              <Icon name="speaker" /> {reader.part ? t('Stop reading') : t('Read aloud')}
            </button>
          </div>
        </div>
        <ProseEditor id="story-text" world={world} value={chapter.body} fill marks={marks} reveal={reveal} label={chapter.title ? t('Text of {title}', { title: chapter.title }) : t('Text of this chapter')}
          onInput={(body) => actions.onChange({ ...chapter, body })} onOpen={actions.onOpen} onPick={onPick} />
        {reader.bar}
        <ChapterPictures pictures={pictures}
          onShow={(p) => actions.onJump({ chapter: chapter.file, start: p.start, end: p.end, quote: chapter.body.slice(p.start, p.end) })}
          onCaption={(p, caption) => actions.onChange({ ...chapter, body: captionPicture(chapter.body, p, caption) })}
          onRemove={(p) => actions.onChange({ ...chapter, body: removePicture(chapter.body, p) })} />
        {picturing && <ChapterPictureDialog world={world} chapter={chapter} at={picturing} onOpen={actions.onOpen} onPlace={placePicture} onClose={() => setPicturing(null)} />}
        {pick && (guess || pick.passage) && (
          <PickMenu pick={pick} guess={guess} onClose={() => setPick(null)}
            spelling={pick.how === 'menu' && spelling && pick.text.includes(spelling.word) ? spelling : null}
            onSpell={(to) => { if (spelling) fixSpelling(pick, spelling.word, to); }}
            onDictionary={() => { if (spelling) void window.lore.addToDictionary(spelling.word); setPick(null); }}
            onOpen={(id) => { setPick(null); actions.onOpen(id); }}
            onAdd={(type) => { if (guess) setManual({ p: pickProposal(pick, guess, type), mode: 'edit' }); setPick(null); }}
            onLink={() => { if (guess) setManual({ p: pickProposal(pick, guess, guess.type), mode: 'merge' }); setPick(null); }}
            onSearch={() => { setPick(null); actions.onSearch(pick.text); }}
            onAsk={() => { const text = chosenText() ?? pick.text; setPick(null); onAsk(text); }} />
        )}
      </section>
      <ProposalsPanel world={world} chapter={chapter} analysis={analysis} actions={actions} manual={manual} onManualDone={() => setManual(null)} />
    </div>
  );
}

// ------------------------------------------------------------------------------------- picked text

/**
 * What to do with picked story text. A selection shows a small chip with the guess ("Add “Saltmere” as
 * Place", or "Open Saltmere" when it exists) and a More button; right-click shows the whole menu.
 * Arrow keys move, Esc closes, and the menu stays inside the window.
 */
function PickMenu({ pick, guess, spelling, onSpell, onDictionary, onClose, onOpen, onAdd, onLink, onSearch, onAsk }: {
  onAsk: () => void;
  /** The picked word is misspelled: its suggestions, and adding it to the dictionary. */
  spelling: Spelling | null;
  onSpell: (to: string) => void;
  onDictionary: () => void;
  pick: TextPick;
  /** What the picked name probably is; none for a passage. */
  guess: Guess | undefined;
  onClose: () => void;
  onOpen: (id: string) => void;
  onAdd: (type: EntryType) => void;
  onLink: () => void;
  onSearch: () => void;
}) {
  const bookLang = useContext(BookLang);
  const [full, setFull] = useState(pick.how === 'menu');
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ x: pick.x, y: pick.y });
  const [size, setSize] = useState('');
  // A layout effect: a plain effect could run after a click on More that came in first, and close the menu again.
  useLayoutEffect(() => setFull(pick.how === 'menu'), [pick]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const y = pick.y + r.height + 8 > innerHeight ? Math.max(8, pick.y - r.height - 8) : pick.y;
    setAt({ x: Math.max(8, Math.min(pick.x, innerWidth - r.width - 8)), y: Math.max(8, Math.min(y, innerHeight - r.height - 8)) });
  }, [pick, full, size]);
  useEffect(() => { if (full) box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(); }, [pick, full, !!spelling]);
  useEffect(() => {
    // A smaller window keeps the menu on screen.
    const onResize = () => { setSize(`${innerWidth}x${innerHeight}`); requestAnimationFrame(() => setSize(`${innerWidth}x${innerHeight}.`)); };
    addEventListener('resize', onResize);
    return () => removeEventListener('resize', onResize);
  }, []);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('mousedown', away, true);
    addEventListener('keydown', esc);
    return () => { removeEventListener('mousedown', away, true); removeEventListener('keydown', esc); };
  }, [onClose]);
  const onKey = (e: KeyboardEvent) => {
    const items = [...box.current!.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null;
    if (go === null || !items.length) return;
    e.preventDefault();
    items[(go + items.length) % items.length]!.focus();
  };
  const short = pick.text.length > 28 ? `${pick.text.slice(0, 27).trimEnd()}…` : pick.text;
  // A longer part of the story: the AI can work on it; adding it as an entry or searching for it would make no sense.
  if (!guess) {
    return (
      <div ref={box} class={`pick-menu pick-passage${full ? ' is-full' : ''}`} style={{ left: `${at.x}px`, top: `${at.y}px` }} onKeyDown={onKey}
        role={full ? 'menu' : 'toolbar'} aria-label={t('The part you chose')}>
        {full && <p class="pick-title" lang={bookLang} aria-hidden="true">“{short}”</p>}
        {full && spelling && (
          <div class="pick-spelling" role="group" aria-label={t('Spelling of “{word}”', { word: spelling.word })}>
            {spelling.suggestions.map((s) => (
              <button key={s} type="button" role="menuitem" class="pick-item pick-spell" onClick={() => onSpell(s)}><Icon name="quill" /> {s}</button>
            ))}
            {!spelling.suggestions.length && <p class="pick-note muted">{t('No suggestions')}</p>}
            <button type="button" role="menuitem" class="pick-item pick-dictionary" onClick={onDictionary}><Icon name="spell-book" /> {t('Add “{word}” to the dictionary', { word: spelling.word })}</button>
            <hr />
          </div>
        )}
        {full
          ? <button type="button" role="menuitem" class="pick-item pick-ask" onClick={onAsk}><Icon name="magic-lamp" /> {t('Ask AI about this part')}</button>
          : <div class="pick-chip"><button type="button" class="small primary pick-ask" onClick={onAsk}><Icon name="magic-lamp" /> {t('Ask AI about this part')}</button></div>}
      </div>
    );
  }
  const label = TYPE_SINGULAR[guess.type];
  return (
    <div ref={box} class={`pick-menu${full ? ' is-full' : ''}`} style={{ left: `${at.x}px`, top: `${at.y}px` }} onKeyDown={onKey}
      role={full ? 'menu' : 'toolbar'} aria-label={t('Add “{text}” to the world', { text: pick.text })}>
      {!full && (
        <div class="pick-chip">
          {guess.existing ? (
            <button type="button" class="small pick-open" onClick={() => onOpen(guess.existing!.id)}><Icon name={TYPE_ICON[guess.type]} /> {t('Open {name}', { name: guess.existing.name })}</button>
          ) : (
            <button type="button" class="small primary pick-add" onClick={() => onAdd(guess.type)} title={t('Add the selection (Ctrl+Shift+A)')}><Icon name={TYPE_ICON[guess.type]} /> {t('Add “{text}” as {type}', { text: short, type: tm(label) })}</button>
          )}
          <button type="button" class="ghost small icon-only pick-more" aria-label={t('More ways to add')} title={t('More')} aria-haspopup="menu" onClick={() => setFull(true)}><Icon class="rot-down" name="play-button" /></button>
        </div>
      )}
      {full && (
        <>
          <p class="pick-title" lang={bookLang} aria-hidden="true">“{short}”</p>
          {spelling && (
            <div class="pick-spelling" role="group" aria-label={t('Spelling of “{word}”', { word: spelling.word })}>
              {spelling.suggestions.map((s) => (
                <button key={s} type="button" role="menuitem" class="pick-item pick-spell" onClick={() => onSpell(s)}><Icon name="quill" /> {s}</button>
              ))}
              {!spelling.suggestions.length && <p class="pick-note muted">{t('No suggestions')}</p>}
              <button type="button" role="menuitem" class="pick-item pick-dictionary" onClick={onDictionary}><Icon name="spell-book" /> {t('Add “{word}” to the dictionary', { word: spelling.word })}</button>
              <hr />
            </div>
          )}
          {guess.existing && <button type="button" role="menuitem" class="pick-item pick-open" onClick={() => onOpen(guess.existing!.id)}><Icon name={TYPE_ICON[guess.type]} /> {t('Open {name}', { name: guess.existing.name })}</button>}
          {ENTRY_TYPES.map((type) => (
            <button key={type} type="button" role="menuitem" class={`pick-item t-${type}${!guess.existing && type === guess.type ? ' is-guess' : ''}`} data-type={type} onClick={() => onAdd(type)}>
              <Icon name={TYPE_ICON[type]} /> {t('Add as {type}', { type: tm(TYPE_SINGULAR[type]) })}{!guess.existing && type === guess.type && <span class="pick-hint">{t('best guess')}</span>}
            </button>
          ))}
          <hr />
          <button type="button" role="menuitem" class="pick-item pick-link" onClick={onLink}><Icon name="linked-rings" /> {t('Link to existing…')}</button>
          <button type="button" role="menuitem" class="pick-item pick-search" onClick={onSearch}><Icon name="magnifying-glass" /> {t('Search the world for “{text}”', { text: short })}</button>
          <button type="button" role="menuitem" class="pick-item pick-ask" onClick={onAsk}><Icon name="magic-lamp" /> {t('Ask AI about “{text}”', { text: short })}</button>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------- proposals

const FIELD_LABEL: Record<keyof ProposalFields, string> = {
  title: 'Title', occupation: 'Occupation', gender: 'Gender', aliases: 'Also called', born: 'Born', died: 'Died', status: 'Status', date: 'Date', place: 'Place', participants: 'Participants', actions: 'Actions', relations: 'Relations',
};

/** Field lines for a proposal card, with names in place of ids. */
function fieldLines(f: ProposalFields, ix: WorldIndex): [string, string][] {
  const name = (r: string) => ix.byIdOf(r)?.name ?? r;
  const out: [string, string][] = [];
  for (const k of Object.keys(FIELD_LABEL) as (keyof ProposalFields)[]) {
    const v = f[k];
    if (v === undefined || (Array.isArray(v) && !v.length)) continue;
    const text = k === 'participants' ? (v as string[]).map(name).join(', ')
      : k === 'aliases' ? (v as string[]).join(', ')
      : k === 'actions' ? (f.actions ?? []).map((a) => [name(a.actor), a.verb, a.target ? name(a.target) : ''].join(' ').trim()).join('; ')
      : k === 'relations' ? (f.relations ?? []).map((r) => (r.from ? t('{relation} {target} (from {date})', { relation: tm(relationLabel(r.type)), target: name(r.target), date: r.from }) : `${tm(relationLabel(r.type))} ${name(r.target)}`)).join('; ')
      : k === 'place' ? name(v as string)
      : String(v);
    out.push([k === 'title' ? tx('rank', 'Title') : t(FIELD_LABEL[k]), text]);
  }
  return out;
}

function ProposalsPanel({ world, chapter, analysis, actions, manual, onManualDone }: {
  world: World; chapter: StoryChapter; analysis: StoryAnalysis; actions: StoryActions;
  /** A proposal made from picked text, shown first with its form open. */
  manual: { p: Proposal; mode: 'edit' | 'merge' } | null;
  onManualDone: () => void;
}) {
  const ix = useMemo(() => new WorldIndex(world), [world]);
  const here = (p: Proposal) => [p.sourceSpan, ...(p.alsoAt ?? [])].some((s) => s.chapter === chapter.file);
  const open = [...analysis.proposals].sort((a, b) => Number(here(b)) - Number(here(a)));
  const existing = [...new Map(analysis.links.filter((l) => l.sourceSpan.chapter === chapter.file).map((l) => [l.entryId, l])).values()]
    .map((l) => ({ entry: ix.byIdOf(l.entryId), span: l.sourceSpan }))
    .filter((x): x is { entry: Entry; span: SourceSpan } => !!x.entry);
  return (
    <section class="proposals" aria-labelledby="proposals-title">
      <div class="pane-head">
        <h2 id="proposals-title"><Icon name="sparkles" /> {t('Proposals')}</h2>
        {open.length > 1 && <button type="button" class="ghost small" onClick={() => actions.onIgnore(open)}><Icon name="semi-closed-eye" /> {t('Ignore all')}</button>}
      </div>
      <p class="muted small">{t('Found in your story. Nothing is added until you choose.')}</p>
      {open.length === 0 && <p class="proposals-empty muted">{t('No new people, places or events found. Try “King Camel was born in 1998.”')}</p>}
      <ul class="proposal-list">
        {manual && <ProposalCard key={`${manual.p.key}:${manual.mode}`} p={manual.p} ix={ix} world={world} initial={manual.mode} onDone={onManualDone} actions={actions} />}
        {open.map((p) => <ProposalCard key={p.key} p={p} ix={ix} world={world} actions={actions} otherChapter={!here(p) ? world.story?.find((c) => c.file === p.sourceSpan.chapter)?.title : undefined} />)}
      </ul>
      {existing.length > 0 && (
        <>
          <h3 class="proposals-sub">{t('Already in your world')}</h3>
          <ul class="exists-list">
            {existing.map(({ entry }) => (
              <li key={entry.id} class="exists-item">
                <button type="button" class="link exists-link" onClick={() => actions.onOpen(entry.id)}>
                  {t('Already exists: {name} ({type})', { name: entry.name, type: lower(tm(TYPE_SINGULAR[entry.type])) })}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {analysis.ignored.length > 0 && (
        <details class="ignored-list">
          <summary>{t('Ignored ({n})', { n: analysis.ignored.length })}</summary>
          <ul>
            {analysis.ignored.map((p) => (
              <li key={p.key}>
                <span>{p.kind === 'create' ? t('New {type} {name}', { type: lower(tm(TYPE_SINGULAR[p.entryType])), name: p.name }) : t('Update {type} {name}', { type: lower(tm(TYPE_SINGULAR[p.entryType])), name: p.name })}</span>
                <button type="button" class="ghost small" onClick={() => actions.onRestore(p.key)}>{t('Restore')}</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function ProposalCard({ p, ix, world, actions, otherChapter, initial, onDone }: {
  p: Proposal; ix: WorldIndex; world: World; actions: StoryActions; otherChapter?: string | undefined;
  /** Picked-text proposals open straight in a form and go away when it closes. */
  initial?: 'edit' | 'merge';
  onDone?: () => void;
}) {
  const bookLang = useContext(BookLang);
  const [mode, setModeRaw] = useState<'view' | 'edit' | 'merge'>(initial ?? 'view');
  const setMode = (m: 'view' | 'edit' | 'merge') => (m === 'view' && onDone ? onDone() : setModeRaw(m));
  const target = p.matchedExistingId ? ix.byIdOf(p.matchedExistingId) : undefined;
  const prev = p.previous ? fieldLines(p.previous, ix) : [];
  return (
    <li class={`proposal t-${p.entryType}${onDone ? ' is-picked' : ''}`} data-key={p.key}>
      <div class="proposal-head">
        <TypeBadge type={p.entryType} short />
        <span class="proposal-name" lang={bookLang}>{p.name}</span>
        <span class="proposal-kind">{onDone ? t('From your selection') : p.kind === 'create' ? t('New {type}', { type: lower(tm(TYPE_SINGULAR[p.entryType])) }) : tx('proposal', 'Update')}</span>
      </div>
      {target && <p class="proposal-target">{tj('Changes {entry}', { entry: <button type="button" class="link" onClick={() => actions.onOpen(target.id)}><EntryLabel entry={target} /></button> })}</p>}
      <dl class="proposal-fields">
        {fieldLines(p.fields, ix).map(([k, v]) => {
          const was = prev.find(([pk]) => pk === k)?.[1];
          return <Fragment key={k}><dt>{k}</dt><dd>{was ? <><s class="muted">{was}</s> <span class="sr-only">{t('changes to')}</span> {v}</> : v}</dd></Fragment>;
        })}
      </dl>
      <button type="button" class="link proposal-quote" onClick={() => actions.onJump(p.sourceSpan)} title={t('Show the sentence')}>
        “{p.sourceSpan.quote}”{otherChapter && <span class="muted"> ({otherChapter})</span>}
      </button>
      {mode === 'view' && (
        <div class="proposal-actions">
          <button type="button" class="primary small" onClick={() => actions.onAdd(p)}><Icon name="check-mark" /> {p.kind === 'create' ? t('Add') : t('Apply')}</button>
          <button type="button" class="small" onClick={() => setMode('edit')}><Icon name="pencil" /> {t('Edit…')}</button>
          {p.kind === 'create' && <button type="button" class="small" onClick={() => setMode('merge')}><Icon name="linked-rings" /> {t('Merge…')}</button>}
          <button type="button" class="ghost small" onClick={() => actions.onIgnore([p])}><Icon name="semi-closed-eye" /> {t('Ignore')}</button>
        </div>
      )}
      {mode === 'edit' && <ProposalForm p={p} onCancel={() => setMode('view')} onSave={(q) => { setMode('view'); actions.onAdd(q); }} />}
      {mode === 'merge' && <MergeForm p={p} world={world} onCancel={() => setMode('view')} onMerge={(id) => { setMode('view'); actions.onMerge(p, id); }} />}
    </li>
  );
}

/** Edit a proposal before adding it: type, name, title, dates, place, and which relations to keep. */
function ProposalForm({ p, onSave, onCancel }: { p: Proposal; onSave: (p: Proposal) => void; onCancel: () => void }) {
  const [type, setType] = useState<EntryType>(p.entryType);
  const [name, setName] = useState(p.name);
  const [f, setF] = useState<ProposalFields>(p.fields);
  const [keep, setKeep] = useState<boolean[]>((p.fields.relations ?? []).map(() => true));
  const text = (k: 'title' | 'occupation' | 'gender' | 'born' | 'died' | 'date' | 'place', label: string) => (
    <label class="field">
      <span>{label}</span>
      <input value={(f[k] as string | undefined) ?? ''} onInput={(e) => setF({ ...f, [k]: e.currentTarget.value })} />
    </label>
  );
  const save = (e: Event) => {
    e.preventDefault();
    const fields: ProposalFields = { ...f, relations: (f.relations ?? []).filter((_, i) => keep[i]) };
    for (const k of ['title', 'occupation', 'gender', 'born', 'died', 'date', 'place'] as const) if (!fields[k]?.trim()) delete fields[k];
    if (!fields.relations?.length) delete fields.relations;
    onSave({ ...p, entryType: type, name: name.trim() || p.name, fields });
  };
  const isCreate = p.kind === 'create';
  return (
    <form class="proposal-form" onSubmit={save} onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      {isCreate && (
        <div class="row">
          <label class="field">
            <span>{t('Type')}</span>
            <Select value={type} onChange={(v) => setType(v as EntryType)} options={ENTRY_TYPES.map((t) => ({ value: t, label: tm(TYPE_SINGULAR[t]), icon: TYPE_ICON[t], tone: `t-${t}` }))} />
          </label>
          <label class="field">
            <span>{t('Name')}</span>
            <input value={name} onInput={(e) => setName(e.currentTarget.value)} autoFocus />
          </label>
        </div>
      )}
      <div class="row">
        {type === 'character' && <>{text('title', tx('rank', 'Title'))}{text('occupation', t('Occupation'))}{text('gender', t('Gender'))}</>}
        {(type === 'character' || type === 'faction' || type === 'place' || type === 'item') && <>{text('born', type === 'character' ? t('Born') : t('Founded / made'))}{text('died', type === 'character' ? t('Died') : t('Ended'))}</>}
        {type === 'event' && <>{text('date', t('Date'))}{text('place', t('Place'))}</>}
      </div>
      {(f.relations ?? []).length > 0 && (
        <fieldset class="proposal-rels">
          <legend>{t('Relations')}</legend>
          {(f.relations ?? []).map((r, i) => (
            <label key={i} class="check">
              <input type="checkbox" checked={keep[i]} onChange={(e) => setKeep(keep.map((k, j) => (j === i ? e.currentTarget.checked : k)))} />
              {r.from ? t('{relation} {target} (from {date})', { relation: tm(relationLabel(r.type)), target: r.target, date: r.from }) : `${tm(relationLabel(r.type))} ${r.target}`}
            </label>
          ))}
        </fieldset>
      )}
      <div class="row">
        <button type="submit" class="primary small"><Icon name="check-mark" /> {isCreate ? t('Add') : t('Apply')}</button>
        <button type="button" class="ghost small" onClick={onCancel}>{t('Cancel')}</button>
      </div>
    </form>
  );
}

/** Fold a proposal into an entry that already exists (the name becomes an alias). */
function MergeForm({ p, world, onMerge, onCancel }: { p: Proposal; world: World; onMerge: (id: string) => void; onCancel: () => void }) {
  const choices = [...world.entries].sort((a, b) => Number(b.type === p.entryType) - Number(a.type === p.entryType) || a.name.localeCompare(b.name));
  const [id, setId] = useState(choices[0]?.id ?? '');
  return (
    <form class="proposal-form" onSubmit={(e) => { e.preventDefault(); if (id) onMerge(id); }} onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      <label class="field">
        <span>{t('Merge “{name}” into', { name: p.name })}</span>
        <Select value={id} onChange={setId} autoFocus options={choices.map((e) => ({ value: e.id, label: `${e.name} (${lower(tm(TYPE_SINGULAR[e.type]))})`, icon: entryIcon(e), tone: `t-${e.type}` }))} />
      </label>
      <div class="row">
        <button type="submit" class="primary small" disabled={!id}><Icon name="linked-rings" /> {t('Merge')}</button>
        <button type="button" class="ghost small" onClick={onCancel}>{t('Cancel')}</button>
      </div>
    </form>
  );
}
