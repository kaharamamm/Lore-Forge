import { useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { entryIcon, insertPicture, proseOnly, scenePrompt, TYPE_ICON, withArtStyle, type ChapterPicture, type Entry, type StoryChapter, type World } from '@lore-forge/core';
import type { PictureService, PictureShape } from '../../shared/api.ts';
import { worldIndex } from '../hooks.ts';
import { t, tj } from '../i18n.tsx';
import { BookLang, WorldDir } from './cover.tsx';
import { Dialog } from './dialog.tsx';
import { Icon } from './icon.tsx';
import { Select } from './select.tsx';
import { drawingNote, PictureServiceLine } from './picture-service.tsx';

const message = (e: unknown): string => ((e as Error)?.message ?? String(e)).replace(/^Error invoking remote method '\w+': (Error: )?/, '');

/** A picture of the book, read once per file. */
function useBookPicture(dir: string | null, file: string | undefined): string | null | undefined {
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!dir || !file) return setSrc(undefined);
    let live = true;
    setSrc(undefined);
    void window.lore.readImage(dir, file).then((s) => live && setSrc(s), () => live && setSrc(null));
    return () => void (live = false);
  }, [dir, file]);
  return src;
}

/**
 * A picture for the chapter, where the caret is: one of the writer's own files, or one the picture service draws.
 * The prompt is built from the passage at the caret and from everyone and everything it names, each with their visual
 * description as they look on the chapter's date, and the book's picture style; it can be changed before drawing.
 * The picture shows here first: it goes into the chapter only when the writer keeps it.
 */
export function ChapterPictureDialog({ world, chapter, at, onOpen, onPlace, onClose }: {
  world: World;
  chapter: StoryChapter;
  /** The caret, or the text chosen, when the dialog opened. */
  at: { start: number; end: number };
  onOpen: (id: string) => void;
  /** Put the picture into the chapter after the passage. */
  onPlace: (file: string, caption: string) => void;
  onClose: () => void;
}) {
  const dir = useContext(WorldDir);
  const bookLang = useContext(BookLang);
  // Who is in the picture: the ones this part of the chapter names, less the ones taken out (someone only spoken
  // of), plus the ones put in (the "she" of the passage).
  const [cast, setCast] = useState<{ out: string[]; added: string[] }>({ out: [], added: [] });
  const scene = useMemo(() => scenePrompt(worldIndex(world), chapter, at, { leaveOut: cast.out, include: cast.added }), [world, chapter.file, at.start, at.end, cast]);
  const built = withArtStyle(scene.prompt, world.manifest.artStyle);
  const [prompt, setPrompt] = useState(built);
  const [edited, setEdited] = useState(false);
  // A prompt nobody changed follows the cast; a changed one stays (Build it again takes the new cast).
  useEffect(() => { if (!edited) setPrompt(built); }, [built]);
  const others = useMemo(() => world.entries.filter((e) => e.type !== 'event' && e.type !== 'note' && !scene.shown.includes(e)).sort((a, b) => a.name.localeCompare(b.name)), [world.entries, scene]);
  const [caption, setCaption] = useState('');
  const [shape, setShape] = useState<PictureShape>('landscape');
  const [service, setService] = useState<PictureService | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The picture drawn or chosen, waiting to be kept; `made` when the service drew it. */
  const [ready, setReady] = useState<{ file: string; made: boolean } | null>(null);
  const shown = useBookPicture(dir, ready?.file);
  useEffect(() => { void window.lore.pictureService().then(setService, () => setService(null)); }, []);
  // Whatever happens to the dialog while the service draws, the answer goes to the dialog that is still open.
  const open = useRef(true);
  useEffect(() => () => void (open.current = false), []);

  /** A picture that was not kept leaves the book's folder again. */
  const drop = (file: string | undefined): void => { if (dir && file) void window.lore.deleteFile(dir, file).catch(() => {}); };
  const draw = async (): Promise<void> => {
    if (!dir) return;
    setBusy(true);
    setProblem(null);
    try {
      const made = await window.lore.chapterPictureMake(dir, chapter.file, prompt, shape);
      if (!open.current) return drop(made.file);
      drop(ready?.file);
      setReady({ file: made.file, made: true });
    } catch (e) {
      if (open.current) setProblem(message(e));
    } finally {
      if (open.current) setBusy(false);
    }
  };
  const choose = async (): Promise<void> => {
    if (!dir) return;
    setProblem(null);
    try {
      const file = await window.lore.chapterPictureImport(dir, chapter.file);
      if (!file) return;
      if (!open.current) return drop(file);
      drop(ready?.file);
      setReady({ file, made: false });
    } catch (e) {
      setProblem(message(e));
    }
  };
  const close = (): void => {
    drop(ready?.file);
    onClose();
  };
  // Where the picture will stand: the start of the paragraph it follows (none: the start of the chapter).
  const where = useMemo(() => {
    const mark = '\u0000';
    const placed = insertPicture(chapter.body, at.end, mark).body;
    const before = proseOnly(placed.slice(0, placed.indexOf(mark))).trim().split(/\n\s*\n/).pop()?.replace(/\s+/g, ' ').trim() ?? '';
    return before.length > 90 ? `${before.slice(0, before.lastIndexOf(' ', 88))}…` : before;
  }, [chapter.body, at.end]);
  return (
    <Dialog title={chapter.title ? t('A picture for {chapter}', { chapter: chapter.title }) : t('A picture for this chapter')} onClose={close} class="make-picture chapter-picture"
      footer={<>
        <button type="button" class="ghost" onClick={close}>{t('Cancel')}</button>
        <button type="button" class="chapter-picture-file" disabled={busy} onClick={() => void choose()} title={t('Use a picture file of your own: PNG, JPEG, WebP or GIF')}><Icon name="open-folder" /> {t('Choose a file…')}</button>
        {ready
          ? <button type="button" class="primary chapter-picture-keep" disabled={busy} onClick={() => { const file = ready.file; setReady(null); onPlace(file, caption); }}><Icon name="check-mark" /> {t('Put it in the chapter')}</button>
          : <button type="button" class="primary chapter-picture-draw" disabled={busy || !service || !prompt.trim()} onClick={() => void draw()}><Icon name="magic-swirl" /> {busy ? t('Drawing…') : t('Draw the picture')}</button>}
      </>}>
      <div class="make-picture-body">
        <p class="chapter-picture-where muted">
          <Icon name="position-marker" />
          <span>{where
            ? tj('It goes after the paragraph that starts: {passage}', { passage: <q lang={bookLang}>{where}</q> })
            : t('It goes at the start of the chapter.')}</span>
        </p>
        {ready && (
          <figure class="chapter-picture-result">
            {shown ? <img src={shown} alt={caption || t('The picture for the chapter')} /> : <div class="thumb-empty">{shown === null ? t('File missing') : t('Loading…')}</div>}
          </figure>
        )}
        <div class="field">
          <label for="chapter-picture-caption">{t('Caption (optional)')}</label>
          <input id="chapter-picture-caption" lang={bookLang} value={caption} placeholder={t('A line under the picture, as in a printed book')} onInput={(e) => setCaption(e.currentTarget.value)} />
        </div>
        <div class="field">
          <label for="chapter-picture-prompt">{t('What the AI draws')}</label>
          <textarea id="chapter-picture-prompt" rows={9} value={prompt} disabled={busy} onInput={(e) => { setPrompt(e.currentTarget.value); setEdited(true); }} />
          <span class="hint">
            {t('Built from this part of the chapter, the visual descriptions of who and what it names (as they look on the chapter\'s date) and the book\'s picture style. Change it as you like.')}{' '}
            {edited && <button type="button" class="link" onClick={() => { setPrompt(built); setEdited(false); }}>{t('Build it again')}</button>}
          </span>
        </div>
        <div class="chapter-picture-cast">
          <span class="chips-label">{t('In the picture')}</span>
          <ul class="link-chips">
            {scene.shown.map((e) => (
              <li key={e.id} class="scene-member">
                <SceneChip entry={e} missing={scene.undescribed.includes(e)} onOpen={() => { close(); onOpen(e.id); }} />
                <button type="button" class="ghost icon-only scene-out" disabled={busy} aria-label={t('Leave {name} out of the picture', { name: e.name })} title={t('Leave {name} out of the picture', { name: e.name })}
                  onClick={() => setCast((c) => ({ out: [...c.out.filter((x) => x !== e.id), e.id], added: c.added.filter((x) => x !== e.id) }))}><Icon name="cancel" /></button>
              </li>
            ))}
          </ul>
          <Select class="scene-add" value="" placeholder={t('Add someone or something…')} aria-label={t('Add someone or something to the picture')}
            onChange={(id) => { if (id) setCast((c) => ({ out: c.out.filter((x) => x !== id), added: [...c.added.filter((x) => x !== id), id] })); }}
            options={others.map((e) => ({ value: e.id, label: e.name, icon: entryIcon(e), tone: `t-${e.type}` }))} />
        </div>
        {scene.undescribed.length > 0 && (
          <p class="make-picture-service is-off chapter-picture-missing" role="note">
            <Icon name="hazard-sign" />
            <span>{scene.undescribed.length === 1
              ? t('{names} has no visual description yet, so the picture service will make up how it looks, and differently each time. Fill in Appearance in the editor to keep it the same in every picture.', { names: scene.undescribed[0]!.name })
              : t('{names} have no visual description yet, so the picture service will make up how they look, and differently each time. Fill in Appearance in the editor to keep them the same in every picture.', { names: scene.undescribed.map((e) => e.name).join(', ') })}</span>
          </p>
        )}
        <div class="chapter-picture-row">
          <div class="field">
            <label for="chapter-picture-shape">{t('Shape')}</label>
            <Select id="chapter-picture-shape" value={shape} onChange={(v) => setShape(v as PictureShape)}
              options={[{ value: 'landscape', label: t('Wide') }, { value: 'square', label: t('Square') }, { value: 'portrait', label: t('Tall') }]} />
          </div>
          {ready?.made && <button type="button" class="ghost small chapter-picture-again" disabled={busy || !service || !prompt.trim()} onClick={() => void draw()}><Icon name="cycle" /> {busy ? t('Drawing…') : t('Draw it again')}</button>}
        </div>
        <PictureServiceLine service={service} />
        {busy && <p class="make-picture-busy" role="status"><Icon name="cycle" class="ask-spin" /> {drawingNote(service)}</p>}
        {problem && <p class="error-line" role="alert"><Icon name="cancel" /> {problem}</p>}
      </div>
    </Dialog>
  );
}

/** Someone or something the picture shows: opens its entry; marked when it has no visual description. */
function SceneChip({ entry, missing, onOpen }: { entry: Entry; missing: boolean; onOpen: () => void }) {
  return (
    <button type="button" class={`entry-chip scene-chip t-${entry.type}${missing ? ' is-missing' : ''}`} onClick={onOpen}
      title={missing ? t('{name} has no visual description. Open it to fill in Appearance.', { name: entry.name }) : t('Open {name}', { name: entry.name })}>
      <Icon name={TYPE_ICON[entry.type]} /> <span class="entry-label-name">{entry.name}</span>{missing && <Icon name="hazard-sign" class="scene-chip-mark" />}
    </button>
  );
}

/**
 * The pictures of the chapter, under its text: each one small, with its caption to change, a way to find its line in
 * the text, and a button that takes it out of the chapter. The text itself shows a picture as one line.
 */
export function ChapterPictures({ pictures, onShow, onCaption, onRemove }: {
  pictures: readonly ChapterPicture[];
  onShow: (p: ChapterPicture) => void;
  onCaption: (p: ChapterPicture, caption: string) => void;
  onRemove: (p: ChapterPicture) => void;
}) {
  if (!pictures.length) return null;
  return (
    <section class="story-pictures" aria-label={t('Pictures in this chapter')}>
      <h3 class="story-pictures-title"><Icon name="photo-camera" /> {pictures.length === 1 ? t('{n} picture in this chapter', { n: pictures.length }) : t('{n} pictures in this chapter', { n: pictures.length })}</h3>
      <ul class="story-pictures-list">
        {pictures.map((p, i) => <PictureRow key={`${p.file}:${i}`} picture={p} onShow={() => onShow(p)} onCaption={(c) => onCaption(p, c)} onRemove={() => onRemove(p)} />)}
      </ul>
    </section>
  );
}

function PictureRow({ picture: p, onShow, onCaption, onRemove }: { picture: ChapterPicture; onShow: () => void; onCaption: (caption: string) => void; onRemove: () => void }) {
  const dir = useContext(WorldDir);
  const bookLang = useContext(BookLang);
  const src = useBookPicture(dir, p.file);
  // The caption is typed here and written into the chapter when the box is left (or Enter): one change, one undo step.
  const [draft, setDraft] = useState(p.caption);
  useEffect(() => setDraft(p.caption), [p.caption]);
  // What the box holds at that moment is what counts, whether or not the typing has been drawn yet.
  const save = (value: string): void => { if (value.trim() !== p.caption) onCaption(value); };
  return (
    <li class="story-picture">
      <button type="button" class="story-picture-thumb" onClick={onShow} title={t('Show where it is in the text')} aria-label={t('Show where the picture is in the text')}>
        {src ? <img src={src} alt="" /> : <span class="thumb-empty">{src === null ? <><Icon name="hazard-sign" /> {t('File missing')}</> : t('Loading…')}</span>}
      </button>
      <input class="story-picture-caption" lang={bookLang} value={draft} placeholder={t('No caption')} aria-label={t('Caption of the picture')}
        onInput={(e) => setDraft(e.currentTarget.value)} onBlur={(e) => save(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(e.currentTarget.value); } }} />
      <button type="button" class="ghost small icon-only story-picture-remove" onClick={onRemove} aria-label={t('Take the picture out of the chapter')} title={t('Take it out of the chapter (the file stays in the book\'s folder)')}><Icon name="trash-can" /></button>
    </li>
  );
}
