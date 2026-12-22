/**
 * Edits whose save was refused because the file changed outside the app at the same moment: "save everything" (the
 * window closing, an export, a rename everywhere) is only done once each is merged with that change and written.
 * Pure, so it is tested without the app (test/settle.test.ts).
 */
export interface Clashes {
  /** The refused edits still to settle: their key -> the file's path. */
  clashed: Map<string, string>;
  /** Reads the files again and merges the waiting edits with them; false when it has to be tried again. */
  merge: (paths: string[]) => Promise<boolean>;
  /** Writes everything waiting; false when something could not be written. A new refusal is added to `clashed`. */
  write: () => Promise<boolean>;
  wait: (ms: number) => Promise<void>;
  now: () => number;
}

/** How long to keep trying, in ms: shorter than the window waits before it asks (main.ts, the close event). */
export const SETTLE_MS = 5000;

/** True once no refused edit is left; false when one could not be saved in time. */
export async function settleClashes(c: Clashes, limit = SETTLE_MS): Promise<boolean> {
  const end = c.now() + limit;
  while (c.clashed.size) {
    if (c.now() >= end) return false;
    const now = [...c.clashed];
    if (!(await c.merge([...new Set(now.map(([, path]) => path))]))) {
      await c.wait(150);
      continue;
    }
    for (const [key] of now) c.clashed.delete(key);
    if (!(await c.write())) return false;
  }
  return true;
}
