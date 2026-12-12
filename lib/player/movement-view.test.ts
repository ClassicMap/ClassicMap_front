/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  activeMoment,
  fractionIn,
  mergeFileMoments,
  movementOffsetMs,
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

describe('지금 들을 곳', () => {
  const moments = mergeFileMoments([
    [{ atMs: 1_154_000, label: '절정' }],
    [
      { atMs: 1_107_000, label: '커지기 시작' },
      { atMs: 1_154_000, label: '같은 시각 다른 노트' },
    ],
    [{ atMs: 1_160_000, label: '바로 다음' }],
  ]);

  test('여러 노트를 시각 순서로 모으고 같은 시각은 하나만', () => {
    assert.deepEqual(
      moments.map((moment) => moment.label),
      ['커지기 시작', '절정', '바로 다음']
    );
  });

  test('1초 전부터 켠다', () => {
    assert.equal(activeMoment(moments, 1_105_999), null);
    assert.equal(activeMoment(moments, 1_106_000)?.label, '커지기 시작');
  });

  test('길어야 12초', () => {
    assert.equal(activeMoment(moments, 1_118_999)?.label, '커지기 시작');
    assert.equal(activeMoment(moments, 1_119_000), null);
  });

  test('다음 지점이 켜지기 직전까지만', () => {
    assert.equal(activeMoment(moments, 1_158_999)?.label, '절정');
    assert.equal(activeMoment(moments, 1_159_000)?.label, '바로 다음');
    assert.equal(activeMoment(moments, 1_172_000), null);
  });

  test('들을 곳이 없으면 없다', () => {
    assert.equal(activeMoment([], 1_154_000), null);
  });
});

describe('노트 시간을 악장 기준으로', () => {
  test('띠가 악장 중간에서 시작하면 악장 처음부터 잰다', () => {
    // 띠가 1악장 2:00(129초)에서 시작, 노트 0:30 → 1악장 처음부터 2:30
    assert.equal(movementOffsetMs(media, 129_000, 30_000), 150_000);
  });

  test('띠 시작이 악장 시작이면 그대로', () => {
    assert.equal(movementOffsetMs(media, 1_088_000, 66_000), 66_000);
  });

  test('띠가 다음 악장까지 걸치면 그 지점이 든 악장 기준', () => {
    assert.equal(movementOffsetMs(media, 1_300_000, 100_000), 25_000);
  });

  test('원본 정보가 없거나 악장을 모르면 띠 기준 그대로', () => {
    assert.equal(movementOffsetMs(null, 129_000, 30_000), 30_000);
    assert.equal(movementOffsetMs({ parts: [] }, 129_000, 30_000), 30_000);
  });

  test('악장이 없는 단악장 곡은 막대처럼 작품 처음부터 잰다', () => {
    const work = { startMs: 4_000, endMs: 200_000 };
    assert.equal(movementOffsetMs({ parts: [], work }, 60_000, 30_000), 86_000);
  });
});
