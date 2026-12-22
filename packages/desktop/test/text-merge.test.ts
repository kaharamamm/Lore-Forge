import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeText, moveCaret } from '../src/renderer/text-merge.ts';

const P = ['The well was dry.', 'Leyla looked down and saw nothing at all.', 'Behind her the wind moved the sand.', 'She called his name twice.', 'Nobody answered from the dark.'];
const text = (...p: string[]) => `${p.join('\n\n')}\n`;
const with_ = (i: number, s: string) => P.map((p, j) => (j === i ? s : p));

test('changes to different paragraphs are both kept, also side by side', () => {
  const mine = text(...with_(1, 'Leyla looked down and saw a lamp.'));
  const theirs = text(...with_(2, 'Behind her the wind lifted the sand.'));
  assert.deepEqual(mergeText(text(...P), mine, theirs), { text: text(P[0]!, 'Leyla looked down and saw a lamp.', 'Behind her the wind lifted the sand.', P[3]!, P[4]!), lost: false });
});

test('one side adds, takes out or rewrites a stretch while the other types elsewhere', () => {
  const mine = text(...with_(4, 'Nobody answered from the dark, not even the bird.'));
  const theirs = text(P[0]!, 'New between.', 'Leyla looked down and saw nothing.', P[3]!, P[4]!);
  assert.equal(mergeText(text(...P), mine, theirs).text, text(P[0]!, 'New between.', 'Leyla looked down and saw nothing.', P[3]!, 'Nobody answered from the dark, not even the bird.'));
});

test('both write on at the end: both stay, the first side first', () => {
  const r = mergeText(text(...P), text(...P, 'I typed this line.'), text(...P, 'A helper wrote another ending.', 'And one more.'));
  assert.deepEqual(r, { text: text(...P, 'I typed this line.', 'A helper wrote another ending.', 'And one more.'), lost: false });
  // An older state of the line being typed is not a second line.
  assert.deepEqual(mergeText(text(...P), text(...P, 'I typed this line.'), text(...P, 'I typed th', 'And one more.')), { text: text(...P, 'I typed this line.', 'And one more.'), lost: false });
  assert.equal(mergeText('One.', 'One.', 'One.\n\nTwo.').text, 'One.\n\nTwo.');
  assert.equal(mergeText('One.\n', 'One more.\n', 'One.\n\nTwo.\n').text, 'One more.\n\nTwo.\n', 'the paragraph before the new one gets its empty line');
});

test('the same paragraph changed by both: the first side stays, and the result says so', () => {
  const mine = text(...with_(1, 'Leyla looked down and saw a lamp.'));
  const theirs = text(...with_(1, 'Leyla looked down and heard a voice.').slice(0, 4), 'Nobody answered.');
  const r = mergeText(text(...P), mine, theirs);
  assert.equal(r.lost, true);
  assert.equal(r.text, text(...with_(1, 'Leyla looked down and saw a lamp.').slice(0, 4), 'Nobody answered.'), 'what else the other side changed is kept');
  assert.equal(mergeText(text(...P), mine, mine).lost, false);
  // Changed here, taken out there: it stays.
  assert.equal(mergeText(text(...P), mine, text(P[0]!, ...P.slice(2))).text, mine);
});

test('single line breaks (verse) and texts with no base stay as written', () => {
  assert.equal(mergeText('a one\nb two\nc three', 'a one\nb two!\nc three', 'a zero\nb two\nc three').text, 'a zero\nb two!\nc three');
  assert.equal(mergeText('', 'Mine.\n', 'Theirs.\n').text, 'Mine.\n\nTheirs.\n');
  assert.equal(mergeText('\n\nStart.', '\n\nStart.\n\nMore.', '\n\nStart!').text, '\n\nStart!\n\nMore.');
});

test('random edits: every change made by one side only is in the result', () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const word = () => 'lamp sand well wind moon door bird salt river stone'.split(' ')[rnd(10)]!;
  for (let run = 0; run < 400; run++) {
    const base = Array.from({ length: 4 + rnd(12) }, (_, i) => `P${i} ${Array.from({ length: 6 }, word).join(' ')}.`);
    const mine = [...base];
    const theirs = [...base];
    const own = new Set<number>();
    const other = new Set<number>();
    for (let k = 0; k < 3; k++) {
      const i = rnd(base.length);
      if (rnd(2) && !other.has(i)) { own.add(i); mine[i] = `${base[i]} mine${run}`; } else if (!own.has(i)) { other.add(i); theirs[i] = `${base[i]} theirs${run}`; }
    }
    const want = base.map((p, i) => (own.has(i) ? mine[i]! : other.has(i) ? theirs[i]! : p));
    assert.deepEqual(mergeText(text(...base), text(...mine), text(...theirs)), { text: text(...want), lost: false });
  }
});

test('a very long chapter is merged quickly', () => {
  const base = Array.from({ length: 3000 }, (_, i) => `Paragraph ${i} of a long story about sand.`);
  const mine = base.map((p, i) => (i === 10 ? `${p} Mine.` : p));
  const theirs = base.map((p, i) => (i === 2900 ? `${p} Theirs.` : p));
  const t0 = performance.now();
  const r = mergeText(text(...base), text(...mine), text(...theirs));
  assert.ok(r.text.includes('Mine.') && r.text.includes('Theirs.') && !r.lost);
  assert.ok(performance.now() - t0 < 2000);
});

test('the caret stays in its line when text comes in above, below or in another paragraph', () => {
  const from = text(...P);
  const at = from.indexOf('wind');
  const to = text('New first.', ...with_(4, 'Changed.'));
  assert.equal(moveCaret(from, to, at), to.indexOf('wind'));
  assert.equal(moveCaret(from, from, at), at);
  assert.equal(moveCaret('abc', '', 2), 0);
  assert.equal(moveCaret(from, text(...with_(2, 'Behind her the wind moved.')), at), at);
});

test('paragraphs rewritten beyond recognition are still told apart', () => {
  assert.deepEqual(mergeText('Red.\n\nBlue.\n', 'Green.\n\nBlue.\n', 'White.\n\nBlack.\n'), { text: 'Green.\n\nBlack.\n', lost: true });
});

test('the same paragraph put in by both is there once, also beside a rewrite', () => {
  assert.equal(mergeText('Red.', 'Blue.\n\nEnd.', 'Red.\n\nEnd.').text, 'Blue.\n\nEnd.');
  assert.equal(mergeText('Red.', 'Red.\n\nEnd.', 'Blue.\n\nEnd.').text, 'Blue.\n\nEnd.');
});

test('a paragraph shortened or taken out by the other side is reported', () => {
  assert.deepEqual(mergeText('She stopped.', 'She ran away.', 'She ran'), { text: 'She ran away.', lost: true });
  assert.equal(mergeText(text(...P), text(...with_(1, 'Leyla looked down and saw a lamp.')), text(P[0]!, ...P.slice(2))).lost, true);
});

test('an empty line one side puts between two paragraphs stays when the other changes the one before it', () => {
  assert.equal(mergeText('A\nB\nC', 'A\nB\n\nC', 'A\nB!\nC').text, 'A\nB!\n\nC');
  assert.equal(mergeText('A\nB\nC', 'A\nB!\nC', 'A\nB\n\nC').text, 'A\nB!\n\nC');
  assert.equal(mergeText('A\nB\nC', 'A!\nB\nC', 'A\nB\n\nC').text, 'A!\nB\n\nC');
});
