import { isEnded, LIFECYCLE, TYPE_ICON, TYPE_SINGULAR, type Entry, type EntryType } from '@lore-forge/core';
import { lower, t, tm } from '../i18n.tsx';
import { Icon } from './icon.tsx';
import { Portrait } from './cover.tsx';

/** Emoji + type word, in the type colour. Never colour alone. */
export function TypeBadge({ type, short }: { type: EntryType; short?: boolean }) {
  return (
    <span class={`type-badge t-${type}`}>
      <Icon name={TYPE_ICON[type]} />
      <span class={short ? 'sr-only' : undefined}>{tm(TYPE_SINGULAR[type])}</span>
    </span>
  );
}

/** Tombstone + "dead" (or destroyed, dissolved) when the entry has ended; nothing otherwise. */
export function EndedMark({ entry }: { entry: Entry }) {
  const lc = LIFECYCLE[entry.type];
  if (!lc || !isEnded(entry)) return null;
  return (
    <span class="ended-mark" title={tm(lc.endedWord)}>
      <Icon name={lc.endedIcon} />
      <span class="sr-only"> ({tm(lc.endedWord)})</span>
    </span>
  );
}

/** Emoji, name and ended mark, for lists, chips and links. */
export function EntryLabel({ entry }: { entry: Entry }) {
  return (
    <span class={`entry-label t-${entry.type}${isEnded(entry) ? ' is-ended' : ''}`}>
      <Icon class="type-icon" name={TYPE_ICON[entry.type]} />
      <span class="entry-label-name">{entry.name}</span>
      <EndedMark entry={entry} />
    </span>
  );
}

/** A clickable entry: its picture (or its emblem in the type colour) and name in a pill, as in the sidebar. */
export function EntryLink({ entry, onOpen }: { entry: Entry; onOpen: (id: string) => void }) {
  return (
    <button type="button" class={`entry-chip has-portrait t-${entry.type}${isEnded(entry) ? ' is-ended' : ''}`} onClick={() => onOpen(entry.id)} title={t('Open {type} {name}', { type: lower(tm(TYPE_SINGULAR[entry.type])), name: entry.name })}>
      <Portrait entry={entry} size="xs" />
      <span class="entry-label-name">{entry.name}</span>
      <EndedMark entry={entry} />
      <span class="sr-only">, {lower(tm(TYPE_SINGULAR[entry.type]))}</span>
    </button>
  );
}
