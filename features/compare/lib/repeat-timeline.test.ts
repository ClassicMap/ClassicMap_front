/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { FollowWindows } from '@/features/compare/lib/focus-follow';
import {
  fromVirtual,
  pieceAt,
  repeatPassesOf,
  repeatTimelineOf,
  toVirtual,
  virtualAt,
} from '@/features/compare/lib/repeat-timeline';
import { referenceOf } from '@/lib/player/media-alignment';
import type { MediaAlignmentSet } from '@/types/models';

const STEP = 500;

function line(start: number, count: number, gap: number): number[] {
  return Array.from({ length: count }, (_, index) => start + index * gap);
}

const folded = (sourceId: number, start: number) => ({
  sourceId,
  runs: [
    { referenceStartMs: 1_510_000, positionsMs: line(start, 233, 480) },
    { referenceStartMs: 1_626_500, positionsMs: line(start + 2000, 998, 480) },
  ],
  invalid: [],
});

// 운명 4악장 꼴: 57·59 는 반복을 접었고 기준(62)은 반복한다
const set: MediaAlignmentSet = {
  pieceId: 75,
  stepMs: STEP,
  parts: [
    {
      partId: 4,
      referenceSourceId: 62,
      referenceStartMs: 1_510_000,
      referenceEndMs: 2_125_000,
      sources: [folded(57, 1_375_000), folded(59, 100_000)],
    },
  ],
};

const windows: FollowWindows = {
  a: { sourceId: 57, partId: 4, range: { startMs: 1_375_000, endMs: 1_858_788 }, startSec: 1375 },
  b: { sourceId: 62, partId: 4, range: { startMs: 1_510_000, endMs: 2_125_000 }, startSec: 1510 },
};
const LENGTH = 483.788;
// 첫째 판 끝(1486.36)과 되감긴 첫 점(1377)
const FIRST_END = 111.36;
const REWOUND = 2;

const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 0.01, `${actual} ≉ ${expected}`);

describe('반복 없는 쪽의 늘인 시간축', () => {
  test('되감아 다시 듣는 만큼 길어지고 그 구간이 끼워진다', () => {
    const timeline = repeatTimelineOf(set, windows, 'a', LENGTH);
    assert.ok(timeline);
    near(timeline.lengthSec, LENGTH + FIRST_END - REWOUND);
    assert.equal(timeline.pieces.length, 2);
    near(timeline.inserted[0].startSec, FIRST_END);
    near(timeline.inserted[0].endSec, FIRST_END + FIRST_END - REWOUND);
    // 반복하는 쪽은 늘이지 않는다
    assert.equal(repeatTimelineOf(set, windows, 'b', 615), null);
    // 둘 다 접었으면 늘이지 않는다
    const both: FollowWindows = {
      a: windows.a,
      b: { sourceId: 59, partId: 4, range: { startMs: 100_000, endMs: 600_000 }, startSec: 100 },
    };
    assert.equal(repeatTimelineOf(set, both, 'a', LENGTH), null);
  });

  test('같은 실제 위치라도 판(기준 시각)에 따라 가상 위치가 다르다', () => {
    const timeline = repeatTimelineOf(set, windows, 'a', LENGTH);
    assert.ok(timeline);
    assert.equal(pieceAt(timeline, null), 0);
    assert.equal(pieceAt(timeline, 1_554_000), 0);
    assert.equal(pieceAt(timeline, 1_630_000), 1);
    near(toVirtual(timeline, 5, 0), 5);
    near(toVirtual(timeline, 5, 1), FIRST_END + 3);
    near(toVirtual(timeline, LENGTH, 1), timeline.lengthSec);
    assert.deepEqual(fromVirtual(timeline, 5), { seconds: 5, piece: 0, nearReferenceMs: null });
    const inside = fromVirtual(timeline, FIRST_END + 40);
    assert.equal(inside.piece, 1);
    near(inside.seconds, REWOUND + 40);
    assert.equal(timeline.pieces[1].passReferenceMs, 1_626_500);
  });

  test('반복하는 쪽에는 첫째 판(도돌이표 자리)과 상대가 되감아 같이 듣는 둘째 판', () => {
    const [passes] = repeatPassesOf(set, windows, 'b');
    near(passes.first.startSec, (2000 / 480) * 0.5);
    near(passes.first.endSec, 116.5);
    near(passes.second.startSec, 116.5);
    near(passes.second.endSec, 116.5 + ((FIRST_END - REWOUND) / 0.48) * 0.5);
    assert.deepEqual(repeatPassesOf(set, windows, 'a'), []);
  });

  test('판을 모르면 실제 위치가 든 첫 토막으로 잰다', () => {
    const timeline = repeatTimelineOf(set, windows, 'a', LENGTH);
    assert.ok(timeline);
    near(virtualAt(timeline, 50), 50);
    near(virtualAt(timeline, 50, 1), FIRST_END + 48);
    // 첫째 판 끝 뒤는 둘째 판에만 있다
    near(virtualAt(timeline, 300), FIRST_END + 298);
    near(virtualAt(timeline, 300, 0), FIRST_END + 298);
  });
  test('늘인 바를 누른 자리는 띠 어디든 그 판으로 간다(띠 뒤쪽이 첫째 판으로 돌아가지 않는다)', () => {
    const timeline = repeatTimelineOf(set, windows, 'a', LENGTH);
    assert.ok(timeline);
    const part = set.parts[0];
    const passOf = (virtualSec: number) => {
      const at = fromVirtual(timeline, virtualSec);
      const reference = referenceOf(set, part, 57, (1375 + at.seconds) * 1000, at.nearReferenceMs);
      assert.ok(reference !== null);
      return reference >= 1_626_500 ? 'second' : 'first';
    };
    // 1:52 ‖: 바로 앞은 첫째 판, 끼운 구간(1:52~3:41) 전체와 :‖ 근처는 둘째 판
    assert.equal(passOf(FIRST_END - 0.5), 'first');
    for (const virtualSec of [FIRST_END + 0.1, 150, 180, 210, 220, FIRST_END * 2 - REWOUND - 0.1])
      assert.equal(passOf(virtualSec), 'second', `${virtualSec}`);
    assert.equal(passOf(FIRST_END * 2 - REWOUND + 5), 'second');
  });
});
