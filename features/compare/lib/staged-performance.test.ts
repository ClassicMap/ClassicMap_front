import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stagedPerformance } from '@/features/compare/lib/staged-performance';
import type { ComparisonPerformance } from '@/types/models';

function performance(id: number, artistId: number): ComparisonPerformance {
  // 고르는 데 쓰는 id 와 주 연주자만 채운다
  return { id, credits: [{ artistId, isPrimary: true }] } as ComparisonPerformance;
}

const SECTION = [performance(1, 10), performance(2, 20), performance(3, 30)];

test('눌러서 온 연주가 이 구간에 있으면 그 연주', () => {
  assert.equal(stagedPerformance(SECTION, 3, 20)?.id, 3);
});

test('다른 구간으로 옮기면 듣고 있는 연주자의 연주', () => {
  assert.equal(stagedPerformance(SECTION, 99, 20)?.id, 2);
  assert.equal(stagedPerformance(SECTION, null, 30)?.id, 3);
});

test('듣는 연주자가 없거나 이 구간에 없으면 첫 연주, 연주가 없으면 없음', () => {
  assert.equal(stagedPerformance(SECTION, null, null)?.id, 1);
  assert.equal(stagedPerformance(SECTION, null, 40)?.id, 1);
  assert.equal(stagedPerformance([], null, 10), undefined);
});
