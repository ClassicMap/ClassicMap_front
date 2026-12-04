/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  clipSecondsAt,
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

  test('클립 → 원본: 처음·끝 근처면 null(위치를 지운다)', () => {
    assert.equal(sourceSecondsAt(10, band), 1_377);
    assert.equal(sourceSecondsAt(0, band), null);
    assert.equal(sourceSecondsAt(63.5, band), null);
    // 미디어가 알린 길이를 주면 그 길이로 끝을 본다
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
