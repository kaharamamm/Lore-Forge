// Stands in for the Codex command in tests: reads the task from stdin, answers with Codex's JSON events, and
// (unless told otherwise) leaves a 1x1 PNG as picture.png in the working folder, as the real one does.
//   FAKE_CODEX=ok (default) | nofile (says it could not draw) | fail (a failed turn) | login (not signed in)
//   FAKE_CODEX_TASK=<file>: the task it was given is written there, with its arguments on the first line.
import { writeFileSync } from 'node:fs';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
let task = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) task += chunk;
if (process.env.FAKE_CODEX_TASK) writeFileSync(process.env.FAKE_CODEX_TASK, `${process.argv.slice(2).join(' ')}\n${task}`);
const say = (e) => console.log(JSON.stringify(e));
const mode = process.env.FAKE_CODEX || 'ok';
say({ type: 'thread.started', thread_id: 'fake-thread' });
say({ type: 'turn.started' });
if (mode === 'login') {
  console.error('Not logged in. Run codex login.');
  process.exit(1);
}
if (mode === 'fail') {
  say({ type: 'turn.failed', error: { message: 'You have hit your usage limit.' } });
  process.exit(1);
}
if (mode === 'nofile') {
  say({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text: 'I cannot draw that.' } });
} else {
  writeFileSync('picture.png', Buffer.from(PNG, 'base64'));
  say({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text: 'picture.png' } });
}
say({ type: 'turn.completed', usage: {} });
