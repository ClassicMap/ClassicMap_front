/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  clipSecondsAt,
  clipSecondsOf,
  migrateSessionV1,
  resumableSeconds,
  sourceSecondsAt,
} from '@/lib/player/play-position';

const band = { startMs: 1_367_000, endMs: 1_431_000 };

describe('클립 좌표 바꾸기', () => {
  test('원본 → 클립: 띠 안이면 클립 초', () => {
    assert.equal(clipSecondsAt(1_377, band), 10);
  });

  test('원본 → 클립: 없거나 띠 밖·끝 근처면 띠 시작(0)', () => {
    assert.equal(clipSecondsAt(undefined, band), 0);
    assert.equal(clipSecondsAt(1_300, band), 0);
    assert.equal(clipSecondsAt(1_367, band), 0);
    assert.equal(clipSecondsAt(1_430.5, band), 0);
    assert.equal(clipSecondsAt(1_500, band), 0);
  });

  test('원본 → 클립(1:1): 띠 앞·없으면 0, 끝 근처도 그대로', () => {
    assert.equal(clipSecondsOf(undefined, band), 0);
    assert.equal(clipSecondsOf(1_300, band), 0);
    assert.equal(clipSecondsOf(1_367, band), 0);
    assert.equal(clipSecondsOf(1_377, band), 10);
    assert.equal(clipSecondsOf(1_430.5, band), 63.5);
    // 명목 길이보다 실제 파일이 길 수 있어 띠 끝 뒤도 자르지 않는다(미디어 길이로 가리는 건 쓰는 쪽)
    assert.equal(clipSecondsOf(1_432, band), 65);
  });

  test('클립 → 원본: 처음이면 null, 길이를 주면 그 끝 근처도 null', () => {
    assert.equal(sourceSecondsAt(10, band), 1_377);
    assert.equal(sourceSecondsAt(0, band), null);
    // 길이를 안 주면 끝은 보지 않는다(네이티브 1:1 에서 소리 안 나는 쪽을 끝 가까이 옮긴 경우)
    assert.equal(sourceSecondsAt(63.95, band), 1_430.95);
    assert.equal(sourceSecondsAt(63.5, band, 64), null);
    assert.equal(sourceSecondsAt(63.5, band, 70), 1_430.5);
  });

  test('이어 들을 위치', () => {
    assert.equal(resumableSeconds(5, 60), 5);
    assert.equal(resumableSeconds(0, 60), null);
    assert.equal(resumableSeconds(-1, 60), null);
    assert.equal(resumableSeconds(59.5, 60), null);
    assert.equal(resumableSeconds(Number.NaN, 60), null);
    // 길이를 모르면 앞쪽만 본다
    assert.equal(resumableSeconds(500, 0), 500);
  });
});

describe('세션 v1 → v2', () => {
  const track = (performanceId: number, startMs: number) => ({
    performanceId,
    pieceId: 1,
    composerId: 1,
    sectorId: 1,
    pieceTitle: '곡',
    sectorName: '구간',
    artistName: '연주자',
    durationSec: 60,
    startMs,
    endMs: startMs + 60_000,
  });

  test('트랙을 아는 연주만 원본 좌표로 옮기고 모르는 연주·처음 위치는 버린다', () => {
    const v1 = {
      current: track(1, 100_000),
      positions: [
        [1, 12.5],
        [2, 3],
        [3, 40],
        [4, 0],
        [5, 'x'],
      ],
      playlist: null,
      origin: 'insert',
      history: [{ track: track(2, 0), origin: 'insert', sourceIndex: null }],
      forward: [{ track: track(4, 50_000), origin: 'insert', sourceIndex: null }],
      autoplayItems: [{ pieceId: 9, sectorId: null }],
    };
    const v2 = JSON.parse(migrateSessionV1(JSON.stringify(v1)) ?? 'null') as typeof v1;
    assert.deepEqual(v2.positions, [
      [1, 112.5],
      [2, 3],
    ]);
    // 나머지 칸은 그대로
    assert.deepEqual(v2.current, v1.current);
    assert.deepEqual(v2.history, v1.history);
    assert.deepEqual(v2.forward, v1.forward);
    assert.deepEqual(v2.autoplayItems, v1.autoplayItems);
  });

  test('없거나 읽을 수 없으면 null', () => {
    assert.equal(migrateSessionV1(null), null);
    assert.equal(migrateSessionV1('{'), null);
    assert.equal(migrateSessionV1('[1]'), null);
    assert.deepEqual(JSON.parse(migrateSessionV1('{}') ?? 'null'), { positions: [] });
  });
});
