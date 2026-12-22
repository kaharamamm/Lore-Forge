import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { LORE_FORGE_VERSION } from '@lore-forge/core';
import type { AboutTexts } from '../../shared/api.ts';
import { t } from '../i18n.tsx';
import { trapTab } from './confirm.tsx';
import { Icon } from './icon.tsx';
import { UpdatesSection } from './updates.tsx';

/** The studio's site (MCVC Games), its maker's own site, and Lore-Forge's code and downloads. */
export const STUDIO_SITE = 'https://mcvcgames.com/';
export const PERSONAL_SITE = 'https://ahmetkadirzengin.com/';
export const SOURCE = 'https://github.com/kaharamamm/Lore-Forge';

/** The licence's name and version, from the first line of LICENSE (the file decides, so a new version needs no code change). */
const licenceName = (texts: AboutTexts | null): string => texts?.licence?.split('\n')[0]?.trim() || 'MCVC Games License';

/** Where to write for permissions and security reports, from NOTICE. */
const contactOf = (texts: AboutTexts | null): string | undefined => /^Contact.*?(\S+@\S+)\s*$/m.exec(texts?.notice ?? '')?.[1];

/** The texts About shows, read once per window (they only change with a new build). */
let cached: Promise<AboutTexts> | null = null;
function useAboutTexts(): AboutTexts | null {
  const [texts, setTexts] = useState<AboutTexts | null>(null);
  useEffect(() => {
    cached ??= window.lore.aboutTexts().catch(() => ({ licence: null, notice: null, notices: null, parts: null }));
    void cached.then(setTexts);
  }, []);
  return texts;
}

/** A long text (a licence, the open-source notices) to read, over whatever is open. */
function TextDialog({ title, text, lang, onClose }: { title: string; text: string; lang?: string; onClose: () => void }) {
  const box = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  // On the page itself, so it is over About (whose box would otherwise hold it underneath).
  return createPortal(
    <div class="modal-backdrop about-backdrop text-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section ref={box} class="about about-dialog text-dialog" role="dialog" aria-modal="true" aria-labelledby="text-dialog-title" onKeyDown={(e) => trapTab(box.current, e)}>
        <header class="about-head dialog-head">
          <h2 id="text-dialog-title" lang={lang}>{title}</h2>
          <button ref={close} type="button" class="ghost small" onClick={onClose}>{t('Close')}</button>
        </header>
        <pre class="dialog-body text-dialog-text" tabIndex={0}>{text}</pre>
      </section>
    </div>,
    document.body,
  );
}

/** `lang`: the title's own language (the licence's name is English, so its I stays dotless in capitals). */
type Reading = { title: string; text: string; lang?: string } | null;

/** Buttons that open Lore-Forge's licence and the open-source parts' licences. */
function LicenceButtons({ texts, onRead, short }: { texts: AboutTexts | null; onRead: (r: Reading) => void; short?: boolean }) {
  const licence = texts?.licence ? [texts.licence, texts.notice].filter(Boolean).join('\n\n\n') : null;
  const partsTitle = texts?.parts ? t('Open-source licences ({n} parts)', { n: texts.parts }) : t('Open-source licences');
  return (
    <>
      <button type="button" class="link-button about-licence" disabled={!licence} onClick={() => licence && onRead({ title: licenceName(texts), text: licence, lang: 'en' })}>
        {short ? t('Licence') : licenceName(texts)}
      </button>
      <button type="button" class="link-button about-notices" disabled={!texts?.notices} onClick={() => texts?.notices && onRead({ title: partsTitle, text: texts.notices })}>
        {short ? t('Open source') : t('Open-source licences')}
      </button>
    </>
  );
}

/** About: Lore-Forge, who made it (MCVC Games, Ahmet Kadir Zengin), updates, the tour, and the licences. */
export function AboutDialog({ onClose, onTour }: { onClose: () => void; onTour?: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  const texts = useAboutTexts();
  const [reading, setReading] = useState<Reading>(null);
  const [folder, setFolder] = useState('');
  useEffect(() => void window.lore.settings().then((s) => setFolder(s.worldsDir), () => undefined), []);
  const contact = contactOf(texts);
  useEffect(() => {
    close.current?.focus();
    // Escape closes a licence being read first, and About only after.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.text-dialog') && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div class="modal-backdrop about-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {/* Centred in the window; the head stays put and only the body scrolls. */}
      <section class="about about-dialog" role="dialog" aria-modal="true" aria-labelledby="about-title">
        <header class="about-head dialog-head">
          <img class="about-app-icon" src="./icon.svg" alt="" width={52} height={52} />
          <div>
            <h2 id="about-title">Lore-Forge</h2>
            <p class="muted">{t('Version {version}', { version: LORE_FORGE_VERSION })} · <a href={SOURCE} target="_blank" rel="noreferrer">{t('Source on GitHub')}</a></p>
          </div>
          <button ref={close} type="button" class="ghost small" onClick={onClose}>{t('Close')}</button>
        </header>
        <div class="dialog-body">
          <div class="about-studio">
            <a class="about-logo-link" href={STUDIO_SITE} target="_blank" rel="noreferrer" aria-label="MCVC Games">
              <img class="about-logo" src="./brand/mcvc-games.svg" alt="MCVC Games" width={122} height={47} />
            </a>
            <div class="about-makers">
              <div class="about-maker">
                <span class="about-maker-label">{t('Made by')}</span>
                <a href={STUDIO_SITE} target="_blank" rel="noreferrer">mcvcgames.com</a>
              </div>
              <div class="about-maker">
                <span class="about-maker-name">Ahmet Kadir Zengin</span>
                <a href={PERSONAL_SITE} target="_blank" rel="noreferrer">ahmetkadirzengin.com</a>
              </div>
            </div>
          </div>
          <p class="about-free muted">{t('Free to use for any purpose, also for books and games you sell. You may read its code; changing, copying or selling Lore-Forge needs permission.')}</p>
          <p class="about-licences"><LicenceButtons texts={texts} onRead={setReading} /></p>
          <dl class="about-facts">
            <dt>{t('Your books')}</dt>
            <dd>{t('Plain Markdown files on your computer, and they are yours.')}{folder && <span class="about-folder">{folder}</span>}</dd>
            {contact && <><dt>{t('Contact')}</dt><dd>{contact}</dd></>}
          </dl>
          <UpdatesSection />
          {onTour && <p class="about-tour-line"><button type="button" class="ghost small about-tour" onClick={onTour}><Icon name="direction-signs" /> {t('Take the tour')}</button> <span class="muted">{t('A short walk through Lore-Forge with the sample world.')}</span></p>}
          <p class="about-copyright muted">© 2026 MCVC Games · Ahmet Kadir Zengin</p>
        </div>
      </section>
      {reading && <TextDialog title={reading.title} text={reading.text} lang={reading.lang} onClose={() => setReading(null)} />}
    </div>
  );
}

/** The line under the library: the version, the licences, the code, and who made Lore-Forge. */
export function LibraryFooter() {
  const texts = useAboutTexts();
  const [reading, setReading] = useState<Reading>(null);
  return (
    <footer class="library-footer">
      <span class="footer-part"><strong>Lore-Forge</strong> <span class="muted">{LORE_FORGE_VERSION}</span></span>
      <span class="footer-part footer-links">
        <LicenceButtons texts={texts} onRead={setReading} short />
        <a class="footer-wide" href={SOURCE} target="_blank" rel="noreferrer">{t('Source on GitHub')}</a>
      </span>
      <span class="footer-spacer" />
      <span class="footer-part footer-made">
        <span class="footer-wide muted">© 2026</span>
        <a href={STUDIO_SITE} target="_blank" rel="noreferrer" aria-label="MCVC Games"><img class="footer-logo" src="./brand/mcvc-games.svg" alt="MCVC Games" width={47} height={18} /></a>
        <a class="footer-wide" href={PERSONAL_SITE} target="_blank" rel="noreferrer">Ahmet Kadir Zengin</a>
      </span>
      {reading && <TextDialog title={reading.title} text={reading.text} lang={reading.lang} onClose={() => setReading(null)} />}
    </footer>
  );
}
