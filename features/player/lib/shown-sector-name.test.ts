import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shownSectorName } from '@/features/player/lib/shown-sector-name';

const bands = [
  { startMs: 100_000, endMs: 160_000, name: '1악장 운명 동기' },
  { startMs: 474_000, endMs: 570_000, name: '2악장 두 주제' },
];
const base = {
  trackName: '1악장 운명 동기',
  trackPartId: 1,
  bands,
  bandsKnown: true,
};

test('띠 안이면 그 구간 이름: 고른 구간이든 다른 구간이든', () => {
  const movement = { partId: 2, name: '2악장 Andante con moto' };
  assert.equal(shownSectorName({ ...base, movement, sourceMs: 120_000 }), '1악장 운명 동기');
  assert.equal(shownSectorName({ ...base, movement, sourceMs: 500_000 }), '2악장 두 주제');
});

test('띠 밖이면 지금 악장 이름(고른 구간과 같은 악장이어도)', () => {
  assert.equal(
    shownSectorName({
      ...base,
      movement: { partId: 1, name: '1악장 Allegro con brio' },
      sourceMs: 300_000,
    }),
    '1악장 Allegro con brio'
  );
  assert.equal(
    shownSectorName({
      ...base,
      movement: { partId: 2, name: '2악장 Andante con moto' },
      sourceMs: 700_000,
    }),
    '2악장 Andante con moto'
  );
});

test('다른 띠를 받는 중이면 같은 악장은 고른 구간 이름, 악장을 모르면 고른 구간 이름', () => {
  const loading = { ...base, bands: bands.slice(0, 1), bandsKnown: false };
  assert.equal(
    shownSectorName({
      ...loading,
      movement: { partId: 1, name: '1악장 Allegro con brio' },
      sourceMs: 300_000,
    }),
    '1악장 운명 동기'
  );
  assert.equal(
    shownSectorName({
      ...loading,
      movement: { partId: 2, name: '2악장 Andante con moto' },
      sourceMs: 500_000,
    }),
    '2악장 Andante con moto'
  );
  assert.equal(shownSectorName({ ...base, movement: null, sourceMs: 700_000 }), '1악장 운명 동기');
});
