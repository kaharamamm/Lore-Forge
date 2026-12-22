/** Saving a file of the open book without writing over what another program saved meanwhile. Plain Node, no Electron. */
import { CHANGED_OUTSIDE, writeChecked as write } from '@lore-forge/core/node';
import { isOwnText, ownWrite } from './watch.ts';

export { CHANGED_OUTSIDE };

/**
 * core's writeChecked for the app: the app's own last write counts as known (a save of the same file just before), and
 * the folder watch learns of the write so it is not echoed back.
 */
export const writeChecked = (full: string, content: string, expect?: string | null): Promise<void> =>
  write(full, content, expect, { known: (text) => isOwnText(full, text), before: () => ownWrite(full, content) });
