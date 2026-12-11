/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  axisAt,
  curveAxisOf,
  replayedOnAxis,
  sampleCurve,
  sourceMsAt,
} from '@/features/compare/lib/aligned-curve';
import type { FollowWindows } from '@/features/compare/lib/focus-follow';
import type { MediaAlignmentSet, MediaLoudness } from '@/types/models';

const STEP = 500;

function line(start: number, count: number, gap: number): number[] {
  return Array.from({ length: count }, (_, index) => start + index * gap);
}

// 운명 4악장 꼴: 57 은 반복을 접었고(둘째 조각이 뒤로 뛴다) 기준 62 는 반복한다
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

// 1초마다 값이 다른 곡선(초 단위 시각의 사인)
const loudness: MediaLoudness = {
  stepMs: 1000,
  startMs: 0,
  curveRelDb: Array.from({ length: 2400 }, (_, index) => -10 + 10 * Math.sin(index / 7)),
};

const near = (actual: number, expected: number, within = 0.01) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≉ ${expected}`);

describe('전곡 1:1 음량 곡선 축', () => {
  test('축은 지도의 기준 시각이고, 기준은 그대로 놓인다', () => {
    const axis = curveAxisOf(set, windows);
    assert.deepEqual(axis.range, { startMs: 1_510_000, endMs: 2_125_000 });
    near(sourceMsAt(set, axis, windows.b, 1_700_000), 1_700_000);
    near(axisAt(set, axis, windows.b, 1_700_000), 1_700_000);
  });

  test('반복을 접은 연주는 반복 자리에서 같은 곡선을 한 번 더 낸다', () => {
    const axis = curveAxisOf(set, windows);
    const first = 1_530_000;
    const second = 1_626_500 + (first - 1_510_000) - 2000 / 0.96;
    // 둘째 판의 같은 자리는 첫째 판과 같은 원본 시각이다
    near(sourceMsAt(set, axis, windows.a, first), sourceMsAt(set, axis, windows.a, second), 1);
    const [one] = sampleCurve(loudness, set, axis, windows.a, { startMs: first, endMs: first }, 1);
    const [two] = sampleCurve(
      loudness,
      set,
      axis,
      windows.a,
      { startMs: second, endMs: second },
      1
    );
    assert.ok(one !== null && two !== null);
    near(one, two, 0.05);
    assert.deepEqual(replayedOnAxis(set, axis, windows, 'a'), [
      { startMs: 1_626_500, endMs: 1_626_500 + ((1_486_360 - 1_377_000) / 480) * STEP },
    ]);
    assert.deepEqual(replayedOnAxis(set, axis, windows, 'b'), []);
  });

  test('같은 원본 시각은 가까운 판을 주면 그 판 자리에 놓인다', () => {
    const axis = curveAxisOf(set, windows);
    assert.ok(axisAt(set, axis, windows.a, 1_400_000) < 1_626_500);
    assert.ok(axisAt(set, axis, windows.a, 1_400_000, 1_660_000) >= 1_626_500);
  });

  test('지도가 없으면 두 악장의 진행률로 맞춘다', () => {
    const axis = curveAxisOf(null, windows);
    assert.equal(axis.reference, null);
    near(sourceMsAt(null, axis, windows.a, 0.5), (1_375_000 + 1_858_788) / 2);
    near(axisAt(null, axis, windows.b, 1_510_000 + 615_000 / 4), 0.25);
    const samples = sampleCurve(loudness, null, axis, windows.a, axis.range, 10);
    assert.equal(samples.length, 10);
    assert.ok(samples.every((value) => value !== null));
  });
});
