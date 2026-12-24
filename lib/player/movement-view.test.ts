/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  bandAt,
  fractionIn,
  isHighlightBand,
  movementRange,
  partAt,
  partNumber,
  spanIn,
} from '@/lib/player/movement-view';
import type { TrackMedia } from '@/lib/player/play-window';
import type { MediaPart } from '@/types/models';

/** 운명 교향곡 정명훈(운영 값): 악장 사이 빈틈이 있고 4악장은 아타카로 들어온다 */
function part(
  ordinal: number,
  number: string,
  startMs: number,
  endMs: number,
  extra: Partial<MediaPart> = {}
): MediaPart {
  return {
    partId: 40500 + ordinal,
    ordinal,
    number,
    label: null,
    labelEn: null,
    startMs,
    endMs,
    attaccaIn: false,
    confidence: 'high',
    ...extra,
  };
}

const parts = [
  part(1, 'I', 9_000, 443_300),
  part(2, 'II', 474_000, 1_060_300),
  part(3, 'III', 1_088_000, 1_375_000, { confidence: 'medium' }),
  part(4, 'IV', 1_375_000, 1_858_800, { attaccaIn: true, confidence: 'medium' }),
];

const media: TrackMedia = {
  files: [{ url: 'x', sourceStartMs: 0, sourceEndMs: 1_898_881 }],
  band: { startMs: 1_088_000, endMs: 1_193_000 },
  work: { startMs: 9_000, endMs: 1_858_800 },
  part: parts[2],
  parts: [parts[3], parts[0], parts[2], parts[1]],
};

describe('지금 악장', () => {
  test('위치가 든 악장', () => {
    assert.equal(partAt(parts, 1_154_000)?.number, 'III');
    assert.equal(partAt(parts, 1_375_000)?.number, 'IV');
  });

  test('악장 사이 빈틈은 앞 악장, 첫 악장 앞은 첫 악장', () => {
    assert.equal(partAt(parts, 460_000)?.number, 'I');
    assert.equal(partAt(parts, 2_000)?.number, 'I');
  });

  test('막대 범위: 순서가 섞여 와도 지금 악장, 다음 악장이 아타카면 끝이 대략', () => {
    const range = movementRange(media, 1154);
    assert.equal(range.fromSec, 1088);
    assert.equal(range.toSec, 1375);
    assert.equal(range.part?.number, 'III');
    assert.equal(range.roughEnd, true);
    assert.equal(movementRange(media, 100).roughEnd, false);
  });

  test('경계가 낮은 확신이면 끝이 대략', () => {
    const low = { ...media, parts: [part(1, 'I', 0, 100_000, { confidence: 'low' })] };
    assert.equal(movementRange(low, 10).roughEnd, true);
  });

  test('악장 정보가 없으면 작품 전체', () => {
    const range = movementRange({ ...media, parts: [] }, 1154);
    assert.deepEqual(range, { fromSec: 9, toSec: 1858.8, part: null, roughEnd: false });
  });

  test('빈틈에서는 막대가 끝에 머문다', () => {
    const range = movementRange(media, 460);
    assert.equal(fractionIn(range, 460), 1);
    assert.equal(fractionIn(range, 9), 0);
  });

  test('칩 글자: 번호가 없으면 몇 번째인지', () => {
    assert.equal(partNumber(parts[2], 2), 'III');
    assert.equal(partNumber({ ...parts[2], number: null }, 2), '3');
    assert.equal(partNumber({ ...parts[2], number: ' ', ordinal: null }, 5), '6');
  });
});

describe('띠 칠하기', () => {
  test('띠가 든 악장에만, 악장 범위로 자른다', () => {
    const third = { fromSec: 1088, toSec: 1375 };
    const band = { fromSec: 1088, toSec: 1193 };
    const span = spanIn(third, band);
    assert.equal(span?.left, 0);
    assert.ok(Math.abs((span?.width ?? 0) - 105 / 287) < 1e-9);
    assert.equal(spanIn({ fromSec: 9, toSec: 443.3 }, band), null);
    // 두 악장에 걸친 띠는 이 악장에 든 만큼만
    assert.deepEqual(spanIn({ fromSec: 0, toSec: 100 }, { fromSec: 80, toSec: 120 }), {
      left: 0.8,
      width: 0.2,
    });
  });
});

describe('하이라이트 띠', () => {
  const work = { fromSec: 9, toSec: 1858.8 };

  test('악장 일부만 덮으면 하이라이트, 악장·작품을 거의 다 덮으면 아니다', () => {
    assert.equal(isHighlightBand(parts, work, { fromSec: 1088, toSec: 1193 }), true);
    // 3악장 전체 구간
    assert.equal(isHighlightBand(parts, work, { fromSec: 1089, toSec: 1374 }), false);
    // 악장 정보가 없는 단악장 곡은 작품 길이로 본다
    assert.equal(isHighlightBand([], work, { fromSec: 100, toSec: 400 }), true);
    assert.equal(isHighlightBand([], work, { fromSec: 10, toSec: 1800 }), false);
  });

  test('지금 위치가 든 띠: 시작 직전부터, 끝은 빼고', () => {
    const bands = [
      { id: 1, fromSec: 100, toSec: 160 },
      { id: 2, fromSec: 300, toSec: 400 },
    ];
    assert.equal(bandAt(bands, 98.9, 1), null);
    assert.equal(bandAt(bands, 99, 1)?.id, 1);
    assert.equal(bandAt(bands, 159.9, 1)?.id, 1);
    assert.equal(bandAt(bands, 160, 1), null);
    assert.equal(bandAt(bands, 350)?.id, 2);
  });

  test('띠가 맞닿거나 겹치면 막 들어온 쪽', () => {
    const bands = [
      { id: 1, fromSec: 100, toSec: 160 },
      { id: 2, fromSec: 160, toSec: 200 },
      { id: 3, fromSec: 190, toSec: 260 },
    ];
    assert.equal(bandAt(bands, 159.5, 1)?.id, 2);
    assert.equal(bandAt(bands, 195, 1)?.id, 3);
    assert.equal(bandAt([...bands].reverse(), 195, 1)?.id, 3);
  });
});
