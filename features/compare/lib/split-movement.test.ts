import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type SectionCast, splitMovementSections } from '@/features/compare/lib/split-movement';

function section(id: number, partId: number | null, artistIds: number[], whole = false) {
  return { id, partId, artistIds, whole } satisfies SectionCast;
}

// 라흐마니노프 3번: 1악장 카덴차 두 판, 2악장, 3악장 두 구간
const RACH3 = [
  section(403, 1, [11, 12, 13]),
  section(80, 1, [21, 22, 23]),
  section(81, 2, [11, 12, 13, 21, 22, 23]),
  section(83, 3, [11, 12, 13, 21, 22, 23]),
  section(82, 3, [21, 22, 23, 11, 12, 13]),
];

test('같은 악장이 연주자별로 나뉘면 그 악장의 구간을 모두, 어느 쪽을 골라도 같은 순서로', () => {
  assert.deepEqual(splitMovementSections(RACH3, 403), [403, 80]);
  assert.deepEqual(splitMovementSections(RACH3, 80), [403, 80]);
});

test('구간이 하나인 악장, 구간이 여럿이어도 연주자가 같은 악장은 빈 목록', () => {
  assert.deepEqual(splitMovementSections(RACH3, 81), []);
  assert.deepEqual(splitMovementSections(RACH3, 83), []);
});

test('한 명만 빠져도 나뉜 것으로 본다. 다 있는 구간을 골라도 사라지지 않는다', () => {
  const sections = [section(1, 1, [1, 2, 3]), section(2, 1, [1, 2, 3, 4])];
  assert.deepEqual(splitMovementSections(sections, 1), [1, 2]);
  assert.deepEqual(splitMovementSections(sections, 2), [1, 2]);
});

test('전곡 구간, 악장이 없는 구간, 모르는 구간은 빈 목록', () => {
  const sections = [
    section(1, null, [1, 2, 3]),
    section(2, null, [4, 5, 6]),
    section(3, 7, [1, 2, 3], true),
    section(4, 7, [4, 5, 6]),
  ];
  assert.deepEqual(splitMovementSections(sections, 1), []);
  assert.deepEqual(splitMovementSections(sections, 3), []);
  // 전곡 구간은 같은 악장이어도 견주지 않는다
  assert.deepEqual(splitMovementSections(sections, 4), []);
  assert.deepEqual(splitMovementSections(sections, 99), []);
  assert.deepEqual(splitMovementSections(sections, undefined), []);
});
