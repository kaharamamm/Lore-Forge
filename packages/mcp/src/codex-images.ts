/**
 * Pictures drawn by Codex, OpenAI's command-line app, signed in with the user's ChatGPT plan: no API key. Codex has
 * an image tool of its own; Lore-Forge starts `codex exec` in an empty temporary folder, hands it the picture prompt
 * on its standard input and asks for the picture as picture.png there. Codex may only write inside that folder. A
 * picture takes about a minute and counts against the plan's Codex usage.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { extname, join } from 'node:path';

/** How to start Codex: a program, what comes before its own arguments (a script, for Node), and extra environment. */
export interface CodexLauncher {
  command: string;
  prefix: string[];
  env: Record<string, string>;
  /** Start it through the system's shell: Windows, where the `codex` on the PATH is a .cmd file. */
  shell?: boolean;
}

/** `codex` from the PATH. The arguments below hold no spaces or quotes, so a shell passes them on as they are. */
export const pathCodex = (): CodexLauncher => ({ command: 'codex', prefix: [], env: {}, shell: process.platform === 'win32' });

/**
 * One run without questions: events as JSON lines, no saved session, the user's own Codex settings left out (their
 * tools and servers have nothing to do here), writing allowed in the working folder only, the prompt from stdin.
 */
export const codexPictureArgs = (ignoreUserConfig = true): string[] => [
  'exec', '--json', '--skip-git-repo-check', '--ephemeral', ...(ignoreUserConfig ? ['--ignore-user-config'] : []),
  '-s', 'workspace-write', '-c', 'approval_policy=never', '-',
];

const SHAPE: Record<string, string> = {
  landscape: 'wide (landscape, about 3:2)',
  portrait: 'tall (portrait, about 2:3)',
  cover: 'tall (portrait, about 2:3)',
  square: 'square (1:1)',
};

/** What Codex is told: draw this one picture with its image tool, in this shape, and leave it as picture.png. */
export function codexPictureTask(prompt: string, aspect: string): string {
  return [
    'Draw one picture with your built-in image generation tool. Do not write code, and do not draw it with code or with shapes: use the image tool.',
    `Format: ${SHAPE[aspect] ?? SHAPE['landscape']}.`,
    'Give the image tool the description below as it is, without leaving parts out or adding to it:',
    '',
    '<<<',
    prompt.trim(),
    '>>>',
    '',
    'Save the picture as picture.png in the current folder. Make no other files and change nothing else. When the file is there, reply with only: picture.png',
  ].join('\n');
}

const PICTURE = /\.(png|jpe?g|webp)$/i;

/** The newest picture file in a folder, if any. */
function newestPicture(dir: string): string | undefined {
  try {
    return readdirSync(dir).filter((f) => PICTURE.test(f)).map((f) => join(dir, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  } catch {
    return undefined;
  }
}

interface Run { code: number | null; out: string; err: string; missing: boolean }

/**
 * Stops a run with everything it started. On Windows Codex runs under cmd.exe (a .cmd launcher), and killing that
 * leaves Codex itself running and holding the temp folder, so the whole process tree is ended.
 */
/** Codex picture runs still going, so the app can stop them when it quits. */
const runs = new Set<ChildProcess>();

/** Stops every Codex picture run still going (the app calls this when it quits). */
export function stopCodexRuns(): void {
  for (const child of runs) stopTree(child);
  runs.clear();
}

export function stopTree(child: ChildProcess): void {
  if (process.platform === 'win32' && child.pid !== undefined) {
    const k = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    k.on('error', () => child.kill());
    return;
  }
  child.kill();
}

function run(l: CodexLauncher, args: string[], cwd: string, input: string, timeoutMs: number): Promise<Run> {
  return new Promise((done) => {
    let out = '';
    let err = '';
    let ended = false;
    const finish = (r: Run): void => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      runs.delete(child);
      done(r);
    };
    const child = spawn(l.command, [...l.prefix, ...args], { cwd, env: { ...process.env, ...l.env }, windowsHide: true, ...(l.shell ? { shell: true } : {}) });
    runs.add(child);
    const timer = setTimeout(() => {
      stopTree(child);
      finish({ code: null, out, err: `${err}\nCodex did not finish in ${Math.round(timeoutMs / 1000)} seconds.`, missing: false });
    }, timeoutMs);
    child.stdout?.on('data', (d: Buffer) => { out += d.toString('utf8'); });
    child.stderr?.on('data', (d: Buffer) => { err += d.toString('utf8'); });
    child.on('error', (e: NodeJS.ErrnoException) => finish({ code: null, out, err: e.message, missing: e.code === 'ENOENT' }));
    child.on('close', (code) => finish({ code, out, err, missing: false }));
    child.stdin?.on('error', () => { /* Codex closed its input: the exit says why */ });
    child.stdin?.end(input);
  });
}

/** What the run said: its conversation id, the last thing Codex wrote, and what went wrong by its own account. */
export function readCodexEvents(out: string): { thread?: string; last?: string; problem?: string } {
  const r: { thread?: string; last?: string; problem?: string } = {};
  for (const line of out.split(/\r?\n/)) {
    if (!line.startsWith('{')) continue;
    let e: { type?: string; thread_id?: string; message?: string; error?: { message?: string }; item?: { type?: string; text?: string; message?: string } };
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type === 'thread.started' && e.thread_id) r.thread = e.thread_id;
    if (e.type === 'item.completed' && e.item?.type === 'agent_message' && e.item.text) r.last = e.item.text.trim();
    if (e.type === 'error' && e.message) r.problem = e.message;
    if (e.type === 'turn.failed' && e.error?.message) r.problem = e.error.message;
    if (e.item?.type === 'error' && e.item.message) r.problem ??= e.item.message;
  }
  return r;
}

const NOT_SIGNED_IN = /not logged in|log ?in again|codex login|unauthori[sz]ed|\b401\b|sign(ed)? ?in/i;
const NOT_FOUND = /is not recognized as an internal or external command|command not found|No such file or directory/i;

/**
 * Has Codex draw a picture and returns its bytes. `launcher`: how to start Codex (the desktop app passes the one it
 * found for Ask AI); without it, `codex` from the PATH.
 */
export async function drawWithCodex(prompt: string, aspect: string, launcher: CodexLauncher = pathCodex(), timeoutMs = 360_000): Promise<Uint8Array> {
  const dir = await mkdtemp(join(tmpdir(), 'lore-forge-codex-'));
  try {
    const task = codexPictureTask(prompt, aspect);
    let r = await run(launcher, codexPictureArgs(), dir, task, timeoutMs);
    // An older Codex that does not know --ignore-user-config: once more without it.
    if (r.code !== 0 && /ignore-user-config/.test(r.err) && /unexpected|unknown|unrecognized/i.test(r.err)) r = await run(launcher, codexPictureArgs(false), dir, task, timeoutMs);
    if (r.missing || NOT_FOUND.test(r.err)) throw new Error('Codex is not installed on this computer (the "codex" command was not found). Install it from https://github.com/openai/codex and sign in with your ChatGPT plan, or choose another picture service in Connect AI.');
    const said = readCodexEvents(r.out);
    // The picture: picture.png in the folder; else whatever picture Codex left there; else the one its image tool kept.
    const kept = said.thread ? join(process.env['CODEX_HOME']?.trim() || join(homedir(), '.codex'), 'generated_images', said.thread) : '';
    const file = [join(dir, 'picture.png')].find((f) => existsSync(f)) ?? newestPicture(dir) ?? (kept ? newestPicture(kept) : undefined);
    if (file && PICTURE.test(extname(file))) return new Uint8Array(await readFile(file));
    const why = said.problem ?? (r.err.split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !/rmcp::transport|^\d{4}-\d\d-\d\dT.*\b(WARN|INFO)\b/.test(s)).pop() || said.last || `it ended with code ${r.code}`);
    if (NOT_SIGNED_IN.test(`${why} ${r.err}`)) throw new Error('Codex is not signed in. Run "codex login" in a terminal and sign in with your ChatGPT plan, then try again.');
    throw new Error(`Codex made no picture: ${why.slice(0, 300)}`);
  } finally {
    // Retried: a stopped Codex can hold the folder for a moment on Windows.
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => {});
  }
}
