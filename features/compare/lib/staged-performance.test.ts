import assert from 'node:assert/strict';
import { test } from 'node:test';

import { neighborPerformance, stagedPerformance } from '@/features/compare/lib/staged-performance';
import type { ComparisonPerformance } from '@/types/models';

function performance(id: number, artistId: number): ComparisonPerformance {
  // 고르는 데 쓰는 id 와 주 연주자만 채운다
  return { id, credits: [{ artistId, isPrimary: true }] } as ComparisonPerformance;
}

const SECTION = [performance(1, 10), performance(2, 20), performance(3, 30)];

test('눌러서 온 연주가 이 구간에 있으면 듣는 연주자보다 앞세운다', () => {
  assert.equal(stagedPerformance(SECTION, { id: 3, artistId: 30 }, 20)?.id, 3);
});

test('다른 구간으로 옮기면 눌러서 온 연주자의 연주', () => {
  assert.equal(stagedPerformance(SECTION, { id: 99, artistId: 30 }, null)?.id, 3);
  assert.equal(stagedPerformance(SECTION, { id: 99, artistId: 30 }, 20)?.id, 3);
});

test('눌러서 온 연주자가 이 구간에 없거나 눌러서 온 게 아니면 듣고 있는 연주자의 연주', () => {
  assert.equal(stagedPerformance(SECTION, { id: 99, artistId: 40 }, 20)?.id, 2);
  assert.equal(stagedPerformance(SECTION, { id: 99, artistId: null }, 20)?.id, 2);
  assert.equal(stagedPerformance(SECTION, null, 30)?.id, 3);
});

test('앞세울 까닭이 있는 연주가 없으면 없음', () => {
  assert.equal(stagedPerformance(SECTION, null, null), undefined);
  assert.equal(stagedPerformance(SECTION, null, 40), undefined);
  assert.equal(stagedPerformance([], { id: 1, artistId: 10 }, 10), undefined);
});

test('←→ 는 기준 연주의 옆으로 돈다', () => {
  assert.equal(neighborPerformance(SECTION, 1, 1)?.id, 2);
  assert.equal(neighborPerformance(SECTION, 3, 1)?.id, 1);
  assert.equal(neighborPerformance(SECTION, 1, -1)?.id, 3);
});

test('기준이 없으면 → 는 첫 연주, ← 는 마지막 연주', () => {
  assert.equal(neighborPerformance(SECTION, null, 1)?.id, 1);
  assert.equal(neighborPerformance(SECTION, null, -1)?.id, 3);
  assert.equal(neighborPerformance([], null, 1), undefined);
});
