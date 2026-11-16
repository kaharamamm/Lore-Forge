import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateImage, imageSetup, IMAGE_PROVIDERS, listImageModels, PROVIDER_INFO, type CodexLauncher } from '../src/images.ts';
import { codexPictureArgs, codexPictureTask, drawWithCodex, readCodexEvents } from '../src/codex-images.ts';

const fake = join(import.meta.dirname, 'fixtures', 'fake-codex.mjs');
const launcher = (env: Record<string, string> = {}): CodexLauncher => ({ command: process.execPath, prefix: [fake], env });

test('ChatGPT (Codex) is a picture service without a key, used only when it is chosen', () => {
  assert.ok(IMAGE_PROVIDERS.includes('codex'));
  assert.equal(PROVIDER_INFO.codex.noKey, true);
  const dir = mkdtempSync(join(tmpdir(), 'lore-codex-'));
  try {
    // Nothing chosen and no key anywhere: no service, even though Codex needs none.
    assert.equal(imageSetup(dir, {}), null);
    writeFileSync(join(dir, 'ai-images.json'), JSON.stringify({ provider: 'codex' }));
    assert.deepEqual(imageSetup(dir, {}), { provider: 'codex', key: '', model: 'image tool' });
    // A key of another service in the environment does not take its place.
    assert.equal(imageSetup(dir, { OPENAI_API_KEY: 'sk-test' })?.provider, 'codex');
    writeFileSync(join(dir, 'ai-images.json'), JSON.stringify({ provider: 'none' }));
    assert.equal(imageSetup(dir, {}), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Codex is asked for one picture: the prompt as it is, the shape, and picture.png in its own folder', async () => {
  const task = codexPictureTask('  A camel by a well.\nNo text.  ', 'portrait');
  assert.match(task, /built-in image generation tool/);
  assert.match(task, /Format: tall \(portrait, about 2:3\)\./);
  assert.match(task, /<<<\nA camel by a well\.\nNo text\.\n>>>/);
  assert.match(task, /Save the picture as picture\.png in the current folder/);
  assert.match(codexPictureTask('x', 'landscape'), /wide \(landscape/);
  assert.match(codexPictureTask('x', 'cover'), /tall \(portrait/);
  assert.match(codexPictureTask('x', 'square'), /square \(1:1\)/);
  // No questions, no saved session, writing in the working folder only, the task from stdin; nothing a shell could split.
  const args = codexPictureArgs();
  assert.deepEqual(args, ['exec', '--json', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '-s', 'workspace-write', '-c', 'approval_policy=never', '-']);
  assert.ok(args.every((a) => !/[\s"'&|<>^%]/.test(a)));
  assert.equal(codexPictureArgs(false).includes('--ignore-user-config'), false);
});

test('a picture drawn by Codex comes back as bytes, and the task reaches it on stdin', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lore-codex-'));
  try {
    const seen = join(dir, 'task.txt');
    const data = await drawWithCodex('A camel by a well.', 'landscape', launcher({ FAKE_CODEX_TASK: seen }));
    assert.equal(Buffer.from(data.subarray(1, 4)).toString(), 'PNG');
    const [args, ...task] = readFileSync(seen, 'utf8').split('\n');
    assert.equal(args, codexPictureArgs().join(' '));
    assert.match(task.join('\n'), /<<<\nA camel by a well\.\n>>>/);
    // Through the same door as the other services: a PNG, named after the service's tool.
    const img = await generateImage({ provider: 'codex', key: '', model: 'image tool', prompt: 'A camel.', aspect: 'square', codex: launcher() });
    assert.deepEqual([img.ext, img.mime, img.model], ['png', 'image/png', 'image tool']);
    assert.deepEqual(await listImageModels('codex', ''), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('when Codex draws nothing, the reason is what it said: no picture, a failed turn, not signed in, not installed', async () => {
  await assert.rejects(drawWithCodex('x', 'square', launcher({ FAKE_CODEX: 'nofile' })), /Codex made no picture: I cannot draw that\./);
  await assert.rejects(drawWithCodex('x', 'square', launcher({ FAKE_CODEX: 'fail' })), /Codex made no picture: You have hit your usage limit\./);
  await assert.rejects(drawWithCodex('x', 'square', launcher({ FAKE_CODEX: 'login' })), /Codex is not signed in\. Run "codex login"/);
  await assert.rejects(drawWithCodex('x', 'square', { command: join(tmpdir(), 'no-such-codex-program'), prefix: [], env: {} }), /Codex is not installed on this computer/);
});

test('Codex events: the conversation, its last words and its own account of a failure', () => {
  const out = ['noise', '{"type":"thread.started","thread_id":"t1"}', '{"type":"item.completed","item":{"type":"agent_message","text":"working"}}', '{"type":"item.completed","item":{"type":"agent_message","text":"picture.png\\n"}}', '{broken'].join('\n');
  assert.deepEqual(readCodexEvents(out), { thread: 't1', last: 'picture.png' });
  assert.equal(readCodexEvents('{"type":"error","message":"stream disconnected"}').problem, 'stream disconnected');
});
