/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  followTargetOf,
  type FollowWindows,
  handOffsetOf,
  sideLockedOf,
} from '@/features/compare/lib/focus-follow';
import type { ClipAlignment, MediaAlignmentSet } from '@/types/models';

const STEP = 500;

function line(start: number, count: number, gap: number): number[] {
  return Array.from({ length: count }, (_, index) => start + index * gap);
}

// 운명 4악장 꼴: A(57)는 반복 없이 둘째 판이 첫째 판으로 되감기고, B 는 기준(62)이라 반복한다
const set: MediaAlignmentSet = {
  pieceId: 75,
  stepMs: STEP,
  parts: [
    {
      partId: 4,
      referenceSourceId: 62,
      referenceStartMs: 1_510_000,
      referenceEndMs: 2_125_000,
      sources: [
        {
          sourceId: 57,
          runs: [
            { referenceStartMs: 1_510_000, positionsMs: line(1_375_000, 233, 480) },
            { referenceStartMs: 1_626_500, positionsMs: line(1_377_000, 998, 480) },
          ],
          invalid: [],
        },
      ],
    },
  ],
};

const windows: FollowWindows = {
  a: { sourceId: 57, partId: 4, range: { startMs: 1_375_000, endMs: 1_858_788 }, startSec: 1375 },
  b: { sourceId: 62, partId: 4, range: { startMs: 1_510_000, endMs: 2_125_000 }, startSec: 1510 },
};

// A 가 둘째 판으로 되감긴 뒤 5초: 기준 시각은 둘째 판, B 는 1:59.625
const A_SEC = 5;
const SECOND_PASS = 1_626_500 + ((1_380_000 - 1_377_000) / 480) * STEP;
const B_SEC = SECOND_PASS / 1000 - 1510;

const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 0.01, `${actual} ≉ ${expected}`);

describe('전곡 1:1 동시 재생 따라가기', () => {
  test('되감긴 뒤 따라가는 쪽을 조금 옮기면 그만큼만 어긋난다', () => {
    near(followTargetOf(set, windows, 'a', A_SEC, 0, SECOND_PASS).seconds, B_SEC);
    const hand = handOffsetOf(set, windows, 'b', B_SEC + 0.5, A_SEC, SECOND_PASS);
    // 첫째 판으로 재면 반복 한 번 길이(약 115초)가 어긋남으로 남는다
    near(hand.offset, 0.5);
    assert.equal(hand.referenceMs, SECOND_PASS);
    near(
      followTargetOf(set, windows, 'a', A_SEC, hand.offset, hand.referenceMs).seconds,
      B_SEC + 0.5
    );

    // 그다음 B 로 바꿔 듣고 B 를 반복 전(0:44.3)으로 옮기면 A 는 첫째 판의 같은 지점(0:42 쯤)으로
    const back = followTargetOf(set, windows, 'b', 44.3, hand.offset, null);
    near(back.seconds, (1_375_000 + ((44_300 - 500) / STEP) * 480) / 1000 - 1375);
    assert.ok(back.referenceMs !== null && back.referenceMs < 1_626_500);
  });

  test('따라가는 쪽을 다른 판으로 옮기면 그 판으로 넘어가고 그 자리에 머문다', () => {
    const hand = handOffsetOf(set, windows, 'b', 44.3, A_SEC, SECOND_PASS);
    assert.ok(hand.referenceMs !== null && hand.referenceMs < 1_626_500);
    assert.ok(Math.abs(hand.offset) < 45);
    near(followTargetOf(set, windows, 'a', A_SEC, hand.offset, hand.referenceMs).seconds, 44.3);
  });

  test('듣는 쪽이 B 일 때 A 를 옮겨도 같은 판으로 잰다', () => {
    const hand = handOffsetOf(set, windows, 'a', A_SEC, B_SEC, SECOND_PASS);
    near(hand.offset, 0);
    near(followTargetOf(set, windows, 'b', B_SEC, hand.offset, hand.referenceMs).seconds, A_SEC);
  });
});

describe('듣지 않는 쪽 잠금', () => {
  const clip = (referencePerformanceId: number): ClipAlignment => ({
    referencePerformanceId,
    stepMs: STEP,
    positionsMs: line(0, 4, STEP),
  });

  test('전곡: 두 원본이 같은 악장 지도에 있으면 잠근다', () => {
    assert.equal(sideLockedOf(windows, set, { a: null, b: null }), true);
  });

  test('전곡: 지도가 없으면 열어 둔다', () => {
    assert.equal(sideLockedOf(windows, null, { a: clip(1), b: clip(1) }), false);
    const other = { ...windows.b, sourceId: 999 };
    assert.equal(sideLockedOf({ a: windows.a, b: other }, set, { a: null, b: null }), false);
  });

  test('클립: 같은 기준 지도를 나누면 잠그고, 없거나 기준이 다르면 열어 둔다', () => {
    assert.equal(sideLockedOf(null, null, { a: clip(7), b: clip(7) }), true);
    assert.equal(sideLockedOf(null, set, { a: clip(7), b: clip(8) }), false);
    assert.equal(sideLockedOf(null, set, { a: clip(7), b: null }), false);
    assert.equal(sideLockedOf(null, null, { a: null, b: null }), false);
  });
});
