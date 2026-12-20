import assert from 'node:assert/strict';
import { test } from 'node:test';

import { changedCount, diffParagraphs, wordDiff } from '@/features/wiki/lib/diff';

test('같은 문단은 같음, 비슷한 문단은 고침으로 짝짓는다', () => {
  const rows = diffParagraphs(
    ['한 해 100회 넘게 무대에 선다.', '로열 콘세르트헤바우 등과 함께 무대에 섰다.'],
    [
      '한 해 100회 넘게 무대에 선다.',
      '로열 콘세르트헤바우 등과 협연했다.',
      '2017년 카네기홀에서 첫 독주회를 열었다.',
    ]
  );
  assert.deepEqual(
    rows.map((row) => row.kind),
    ['same', 'changed', 'added']
  );
  assert.equal(changedCount(rows), 2);
  const changed = rows[1];
  assert.equal(changed.kind, 'changed');
  if (changed.kind === 'changed') {
    const removed = changed.parts.filter((part) => part.kind === 'removed').map((p) => p.text);
    const added = changed.parts.filter((part) => part.kind === 'added').map((p) => p.text);
    assert.equal(removed.join('').trim(), '함께 무대에 섰다.');
    assert.equal(added.join('').trim(), '협연했다.');
  }
});

test('전혀 다른 문단은 지움·넣음으로 둔다', () => {
  const rows = diffParagraphs(['가나다 라마바.'], ['완전히 새로운 문장이다.']);
  assert.deepEqual(
    rows.map((row) => row.kind),
    ['removed', 'added']
  );
});

test('지운 문단', () => {
  const rows = diffParagraphs(['a b', 'c d', 'e f'], ['a b', 'e f']);
  assert.deepEqual(
    rows.map((row) => row.kind),
    ['same', 'removed', 'same']
  );
});

test('낱말 비교는 빈칸을 지킨다', () => {
  const parts = wordDiff('a b c', 'a x c');
  assert.equal(parts.map((part) => part.text).join(''), 'a b' + 'x' + ' c');
  assert.equal(
    parts
      .filter((part) => part.kind !== 'removed')
      .map((part) => part.text)
      .join(''),
    'a x c'
  );
});
