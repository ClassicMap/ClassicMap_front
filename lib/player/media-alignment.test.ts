/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  alignedMoment,
  type AlignedWindow,
  carryRangeRatio,
  referenceOf,
  repeatRewind,
  sharedPart,
  WORK_PART_ID,
} from '@/lib/player/media-alignment';
import type { MediaAlignmentPart, MediaAlignmentSet } from '@/types/models';

const STEP = 500;

function line(start: number, count: number, gap: number): number[] {
  return Array.from({ length: count }, (_, index) => start + index * gap);
}

// 운명 4악장 꼴: 기준(62)은 제시부를 반복하고, 57 은 반복 없이 둘째 판이 첫째 판으로 되감기고, 58 은 반복한다
const part: MediaAlignmentPart = {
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
    {
      sourceId: 58,
      runs: [{ referenceStartMs: 1_510_000, positionsMs: line(1_351_000, 1231, 527) }],
      invalid: [{ referenceStartMs: 2_114_600, referenceEndMs: 2_124_600 }],
    },
    {
      // 57 처럼 반복을 접은 또 다른 연주
      sourceId: 59,
      runs: [
        { referenceStartMs: 1_510_000, positionsMs: line(100_000, 233, 500) },
        { referenceStartMs: 1_626_500, positionsMs: line(101_000, 998, 500) },
      ],
      invalid: [],
    },
  ],
};
const set: MediaAlignmentSet = { pieceId: 75, stepMs: STEP, parts: [part] };

function windowOf(sourceId: number, startMs: number, endMs: number, partId = 4): AlignedWindow {
  return { sourceId, partId, range: { startMs, endMs } };
}
const reference = windowOf(62, 1_510_000, 2_125_000);
const folded = windowOf(57, 1_375_000, 1_858_788);
const repeating = windowOf(58, 1_351_000, 2_000_485);
const alsoFolded = windowOf(59, 100_000, 600_000);

describe('전곡 정렬 지도', () => {
  test('기준의 둘째 판은 반복 없는 연주의 되감긴 자리로 간다', () => {
    const second = 1_626_500 + 10 * STEP;
    const moment = alignedMoment(set, reference, second, folded);
    assert.equal(moment.ms, 1_377_000 + 10 * 480);
    assert.equal(moment.referenceMs, second);
  });

  test('반복 없는 연주의 제시부는 첫째 판으로 간다(C1), 가까운 기준 시각을 주면 그 판으로', () => {
    const ms = 1_380_000;
    const first = referenceOf(set, part, 57, ms);
    assert.ok(first !== null && first < 1_626_500);
    const near = referenceOf(set, part, 57, ms, 1_630_000);
    assert.ok(near !== null && near >= 1_626_500);
    assert.equal(alignedMoment(set, folded, ms, reference).ms, first);
  });

  test('무효 구간·다른 악장·지도 없는 원본은 악장 안 비율', () => {
    const late = 2_120_000;
    const moment = alignedMoment(set, reference, late, repeating);
    assert.equal(moment.ms, carryRangeRatio(late, reference.range, repeating.range));
    const other = windowOf(58, 0, 1000, 3);
    assert.equal(alignedMoment(set, reference, late, other).referenceMs, null);
    const unknown = windowOf(99, 0, 1000);
    assert.equal(alignedMoment(set, reference, late, unknown).referenceMs, null);
    assert.equal(alignedMoment(null, reference, late, repeating).referenceMs, null);
  });

  test('한쪽만 반복하면 반복 없는 쪽이 조각 끝에서 되감긴다(C2)', () => {
    const end = 1_375_000 + 232 * 480;
    const lastRef = 1_510_000 + 232 * STEP;
    // 끝에 닿기 전에는 그대로
    assert.equal(repeatRewind(set, folded, end - 100, reference, lastRef), null);
    assert.deepEqual(repeatRewind(set, folded, end + 50, reference, lastRef), {
      ms: 1_377_000,
      referenceMs: 1_626_500,
    });
    assert.deepEqual(repeatRewind(set, folded, end + 50, repeating, lastRef)?.ms, 1_377_000);
    // 둘 다 반복을 접었으면 되감지 않는다
    assert.equal(repeatRewind(set, folded, end + 50, alsoFolded, lastRef), null);
    // 손으로 조각 끝 훨씬 뒤로 옮겼으면 되감지 않는다
    assert.equal(repeatRewind(set, folded, 1_855_000, reference, lastRef), null);
    // 이미 둘째 판이면 더 되감지 않는다
    assert.equal(repeatRewind(set, folded, 1_858_788, reference, 2_100_000), null);
  });
});

describe('단악장 곡 작품 단위 지도', () => {
  const workSet: MediaAlignmentSet = {
    pieceId: 103,
    stepMs: STEP,
    parts: [],
    work: { ...part, partId: WORK_PART_ID },
  };
  const workWindow = (sourceId: number, startMs: number, endMs: number) =>
    windowOf(sourceId, startMs, endMs, WORK_PART_ID);

  test('창의 악장 id 가 WORK_PART_ID 면 work 지도를 쓴다', () => {
    const from = workWindow(62, 1_510_000, 2_125_000);
    const to = workWindow(58, 1_351_000, 2_000_485);
    assert.equal(sharedPart(workSet, from, to)?.partId, WORK_PART_ID);
    assert.equal(alignedMoment(workSet, from, 1_510_000 + 10 * STEP, to).ms, 1_351_000 + 10 * 527);
    // 작품 단위 지도가 없거나 악장 창과 섞이면 못 쓴다
    assert.equal(sharedPart({ ...workSet, work: null }, from, to), null);
    assert.equal(sharedPart(workSet, from, windowOf(58, 1_351_000, 2_000_485)), null);
    assert.equal(sharedPart(set, from, to), null);
  });
});
