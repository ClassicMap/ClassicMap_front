import assert from 'node:assert/strict';
import { test } from 'node:test';

import { movementCurve, ratioIn } from '@/lib/data/movement-loudness';
import type { MediaPart } from '@/types/models';

function part(startMs: number, endMs: number): MediaPart {
  return {
    partId: 2,
    ordinal: 2,
    number: 'II',
    label: null,
    labelEn: null,
    startMs,
    endMs,
    attaccaIn: false,
    confidence: 'high',
  };
}

/** 원본 곡선: 1초 간격, 원본 3초부터. 값 = -(초 % 10) 라 10초마다 0dB 로 돌아온다 */
const curve = Array.from({ length: 200 }, (_, index) => -((index + 3) % 10));
const loudness = { stepMs: 1_000, startMs: 3_000, curveRelDb: curve };

test('악장 범위로 자르고 그 안에서 가장 센 곳을 0dB 로 다시 맞춘다', () => {
  // 악장 21.5~41.5초: 원래 값 -1.5 ~ -9 사이(악장 안 가장 센 값은 30초의 0)
  const result = movementCurve({ loudness, part: part(21_500, 41_500), work: part(0, 1) });
  assert.ok(result);
  assert.deepEqual(result.range, { startMs: 21_500, endMs: 41_500 });
  const { profile } = result;
  // 20초를 1초 간격으로: 21점, 끝 점이 악장 끝
  assert.equal(profile.curveRelDb.length, 21);
  assert.equal(profile.stepMs, 1_000);
  assert.equal(Math.max(...profile.curveRelDb), 0);
  // 30초(악장 안 8.5초) 근처가 가장 세다
  assert.ok(Math.abs(profile.peakMs - 8_500) <= 1_000, String(profile.peakMs));
  assert.ok(profile.rangeDb > 2);
});

test('곡선 점이 많으면 상한까지 줄인다(점 사이 간격 = 범위 / (점 수 - 1))', () => {
  const result = movementCurve({ loudness, part: part(3_000, 202_000), work: part(0, 1) }, 50);
  assert.ok(result);
  assert.equal(result.profile.curveRelDb.length, 50);
  assert.equal(result.profile.stepMs, 199_000 / 49);
});

test('악장을 모르면 작품 범위', () => {
  const result = movementCurve({ loudness, part: null, work: { startMs: 10_000, endMs: 60_000 } });
  assert.deepEqual(result?.range, { startMs: 10_000, endMs: 60_000 });
});

test('곡선이 없거나 범위를 덮지 못하면 null', () => {
  assert.equal(movementCurve({ loudness: null, part: part(0, 10_000), work: part(0, 1) }), null);
  // 곡선은 3초부터: 0초에 시작하는 악장은 한 칸(1초) 넘게 비어 덮지 못한다
  assert.equal(movementCurve({ loudness, part: part(0, 10_000), work: part(0, 1) }), null);
  // 곡선 끝(202초) 뒤로 넘는 악장
  assert.equal(movementCurve({ loudness, part: part(150_000, 260_000), work: part(0, 1) }), null);
  // 한 칸 안은 덮은 것으로 본다
  assert.ok(movementCurve({ loudness, part: part(2_500, 202_800), work: part(0, 1) }));
});

test('범위 안 진행률', () => {
  const range = { startMs: 10_000, endMs: 20_000 };
  assert.equal(ratioIn(range, 15_000), 0.5);
  assert.equal(ratioIn(range, 10_000), 0);
  assert.equal(ratioIn(range, 9_999), undefined);
  assert.equal(ratioIn(range, 20_001), undefined);
});
