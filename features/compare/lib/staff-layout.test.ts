import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  excerptModel,
  insetSpan,
  paintSpans,
  labelSlots,
  movementModel,
  type StaffModel,
  type StaffSector,
  stepSector,
} from '@/features/compare/lib/staff-layout';
import { placeMovements } from '@/lib/data/movement-staff';
import type { MediaPart } from '@/types/models';

function part(partId: number, startMs: number, endMs: number): MediaPart {
  return {
    partId,
    ordinal: partId,
    number: null,
    label: null,
    labelEn: null,
    startMs,
    endMs,
    attaccaIn: false,
    confidence: 'high',
  };
}

const sector = (id: number, partId: number | null, whole = false): StaffSector => ({
  id,
  partId,
  whole,
});

/** 모든 구간이 칸·띠·오선 밖 중 하나로 닿는다(전곡 구간은 [전곡] 버튼) */
function assertReachable(model: StaffModel, sectors: readonly StaffSector[]) {
  const reached = new Set([
    ...model.blocks.map((block) => block.sectorId),
    ...model.bands.map((band) => band.sectorId),
    ...model.offStaff,
  ]);
  for (const s of sectors) if (!s.whole) assert.ok(reached.has(s.id), `구간 ${s.id} 이 안 닿는다`);
}

test('전곡 모드: 악장 칸, 같은 악장 둘째 구간은 띠로, 원본에 없는 구간은 오선 밖', () => {
  const media = {
    work: { startMs: 0, endMs: 1_000_000 },
    parts: [part(1, 0, 400_000), part(2, 400_000, 1_000_000)],
  };
  const sectors = [
    sector(10, 1),
    sector(11, 1),
    sector(20, 2),
    sector(30, null),
    sector(99, null, true),
  ];
  const layout = placeMovements(
    media,
    [
      { id: 10, partId: 1, band: { startMs: 0, endMs: 60_000 } },
      { id: 11, partId: 1, band: { startMs: 100_000, endMs: 160_000 } },
      { id: 20, partId: 2, band: { startMs: 500_000, endMs: 560_000 } },
      { id: 30, partId: null, band: null },
    ],
    11
  );
  assert.ok(layout);
  const model = movementModel(layout, sectors, 11);
  assert.deepEqual(
    model.blocks.map((block) => [block.key, block.sectorId]),
    [
      ['part-1', 11],
      ['part-2', 20],
    ]
  );
  assert.equal(model.selectedKey, 'part-1');
  assert.deepEqual(model.offStaff, [30]);
  assert.deepEqual(
    model.movements.map((m) => m.partId),
    [1, 2]
  );
  assertReachable(model, sectors);
});

test('전곡 모드: 기준 연주가 치지 않은 판은 칸 이름이 아니라 오선 밖 칩으로', () => {
  const media = {
    work: { startMs: 0, endMs: 1_000_000 },
    parts: [part(1, 0, 400_000), part(2, 400_000, 1_000_000)],
  };
  // 1악장 카덴차 두 판(10·11). 기준 연주는 11 만 친다
  const sectors = [sector(10, 1), sector(11, 1), sector(20, 2)];
  const placed = [
    { id: 10, partId: 1, band: null },
    { id: 11, partId: 1, band: { startMs: 100_000, endMs: 160_000 } },
    { id: 20, partId: 2, band: { startMs: 500_000, endMs: 560_000 } },
  ];
  const layout = placeMovements(media, placed, 20);
  assert.ok(layout);
  const model = movementModel(layout, sectors, 20);
  assert.deepEqual(
    model.blocks.map((block) => block.sectorId),
    [11, 20]
  );
  assert.deepEqual(model.offStaff, [10]);
  assertReachable(model, sectors);
});

test('구간 띠: 칸 앞머리 글리프 뒤 남는 폭에 같은 비율로 다시 놓는다', () => {
  // 칸 100~300px, 글리프 40px → 남는 폭 140~300px(160px)
  assert.deepEqual(insetSpan({ left: 100, width: 50 }, { left: 100, width: 200 }, 40), {
    left: 140,
    width: 40,
  });
  assert.deepEqual(insetSpan({ left: 200, width: 100 }, { left: 100, width: 200 }, 40), {
    left: 220,
    width: 80,
  });
  // 글리프가 없으면(첫 악장) 그대로
  assert.deepEqual(insetSpan({ left: 120, width: 10 }, { left: 100, width: 200 }, 0), {
    left: 120,
    width: 10,
  });
});

test('칠하는 면은 글리프 자리를 빼고 조각낸다', () => {
  const glyphs = [{ left: 97, right: 140 }];
  // 칸이 글리프 자리에서 시작하면 글리프 뒤부터
  assert.deepEqual(paintSpans(100, 300, glyphs), [{ left: 140, width: 160 }]);
  // 글리프를 가로지르면 두 조각
  assert.deepEqual(paintSpans(0, 300, glyphs), [
    { left: 0, width: 97 },
    { left: 140, width: 160 },
  ]);
  // 글리프 밖이면 그대로, 글리프 안에 다 들면 없음
  assert.deepEqual(paintSpans(10, 60, glyphs), [{ left: 10, width: 50 }]);
  assert.deepEqual(paintSpans(100, 130, glyphs), []);
});

test('발췌 오선: 같은 최상위 악장 안 하위 악장(notationPartId)마다 구역을 가른다', () => {
  // 레퀴엠 Sequenz(40091) 안 Confutatis(40096) → Lacrimosa(40097), 다음은 notationPartId 가 없는 옛 응답
  const model = excerptModel(
    [
      { sectorId: 1, partId: 40091, notationPartId: 40096, startMs: 0, endMs: 100 },
      { sectorId: 2, partId: 40091, notationPartId: 40097, startMs: 300, endMs: 400 },
      { sectorId: 3, partId: 40092, startMs: 600, endMs: 700 },
    ],
    [sector(1, 40091), sector(2, 40091), sector(3, 40092)],
    1
  );
  assert.ok(model);
  assert.deepEqual(
    model.movements.map((m) => [m.partId, m.notationPartId]),
    [
      [40091, 40096],
      [40091, 40097],
      [40092, 40092],
    ]
  );
});

test('발췌 오선: 시각 순으로 놓고 악장 경계는 구간 사이 중간', () => {
  const sectors = [sector(2, 2), sector(1, 1), sector(3, 2), sector(4, 3), sector(5, 3)];
  const model = excerptModel(
    [
      { sectorId: 2, partId: 2, startMs: 400, endMs: 500 },
      { sectorId: 1, partId: 1, startMs: 0, endMs: 100 },
      { sectorId: 3, partId: 2, startMs: 600, endMs: 700 },
      { sectorId: 4, partId: 3, startMs: 900, endMs: 1000 },
    ],
    sectors,
    3
  );
  assert.ok(model);
  assert.deepEqual(
    model.blocks.map((block) => block.sectorId),
    [1, 2, 3, 4]
  );
  assert.equal(model.selectedKey, 'sector-3');
  // 경계: (100+400)/2 = 250 → 25%, (700+900)/2 = 800 → 80%
  assert.deepEqual(
    model.movements.map((m) => [m.partId, m.leftPercent, m.widthPercent]),
    [
      [1, 0, 25],
      [2, 25, 55],
      [3, 80, 20],
    ]
  );
  assert.deepEqual(model.offStaff, [5]);
  assertReachable(model, sectors);
});

test('발췌 오선: 악장을 모르는 구간이 하나라도 있으면 악장 구역을 안 그린다', () => {
  const model = excerptModel(
    [
      { sectorId: 1, partId: 1, startMs: 0, endMs: 100 },
      { sectorId: 2, partId: null, startMs: 400, endMs: 500 },
    ],
    [sector(1, 1), sector(2, null)],
    1
  );
  assert.ok(model);
  assert.deepEqual(model.movements, []);
});

test('구간 하나: 축이 없으니 오선 전체를 칸 하나로', () => {
  const model = excerptModel(
    [{ sectorId: 7, partId: 1, startMs: 3_000, endMs: 107_000 }],
    [sector(7, 1)],
    7
  );
  assert.ok(model);
  assert.deepEqual(
    model.blocks.map((b) => [b.leftPercent, b.widthPercent]),
    [[0, 100]]
  );
  assert.deepEqual(
    model.movements.map((m) => [m.partId, m.leftPercent, m.widthPercent]),
    [[1, 0, 100]]
  );
});

test('올릴 구간이 없거나 여럿 중 하나만 올라가면 null(칩 줄로), 전곡 구간만 있으면 빈 오선', () => {
  assert.equal(excerptModel([], [sector(1, null)], 1), null);
  assert.equal(
    excerptModel(
      [{ sectorId: 1, partId: null, startMs: 0, endMs: 100 }],
      [sector(1, null), sector(2, null)],
      1
    ),
    null
  );
  // 전곡 구간 + 발췌 하나는 오선에 둔다
  assert.ok(
    excerptModel(
      [{ sectorId: 1, partId: null, startMs: 0, endMs: 100 }],
      [sector(9, null, true), sector(1, null)],
      1
    )
  );
  const whole = excerptModel([], [sector(9, null, true)], 9);
  assert.ok(whole);
  assert.deepEqual(whole.blocks, []);
  assert.deepEqual(whole.offStaff, []);
});

test('이름 자리: 좁은 칸은 빼고, 고른 칸은 넓혀 적고 겹치는 이름을 뺀다', () => {
  const slots = labelSlots(
    [
      { key: 'a', left: 0, width: 30, selected: false },
      { key: 'b', left: 100, width: 20, selected: true },
      { key: 'c', left: 140, width: 20, selected: false },
      { key: 'd', left: 300, width: 100, selected: false },
      { key: 'e', left: 380, width: 20, selected: false },
    ],
    400,
    { pad: 6 }
  );
  assert.deepEqual(
    slots.map((s) => [s.key, s.edge, s.maxWidth]),
    [
      ['a', 0, 94],
      ['b', 100, 120],
      ['d', 300, 74],
    ]
  );
});

test('이름 자리: 오선 끝의 좁은 칸은 앞 이름과 안 겹치면 칸 오른쪽 끝에 맞춰 적는다', () => {
  const slots = labelSlots(
    [
      { key: 'a', left: 0, width: 100, selected: true },
      { key: 'b', left: 360, width: 30, selected: false },
    ],
    400,
    { pad: 6 }
  );
  assert.deepEqual(
    slots.map((s) => [s.key, s.alignEnd, s.edge, s.maxWidth]),
    [
      ['a', false, 0, 160],
      ['b', true, 10, 96],
    ]
  );
  // 앞 이름이 거기까지 오면 앞 이름을 줄여 자리를 낸다
  const shrunk = labelSlots(
    [
      { key: 'a', left: 200, width: 20, selected: false },
      { key: 'b', left: 360, width: 30, selected: false },
    ],
    400,
    { pad: 6 }
  );
  assert.deepEqual(
    shrunk.map((s) => [s.key, s.edge, s.maxWidth]),
    [
      ['a', 200, 88],
      ['b', 10, 96],
    ]
  );
  // 앞이 고른 이름이거나 줄이면 너무 좁아지면 뺀다
  const crowded = labelSlots(
    [
      { key: 'a', left: 250, width: 20, selected: true },
      { key: 'b', left: 360, width: 30, selected: false },
    ],
    400,
    { pad: 6 }
  );
  assert.deepEqual(
    crowded.map((s) => s.key),
    ['a']
  );
});

test('이름 자리: 오른쪽 끝을 넘는 고른 칸은 칸 오른쪽 끝에 맞춘다', () => {
  const [slot] = labelSlots([{ key: 'z', left: 360, width: 30, selected: true }], 400, { pad: 6 });
  assert.equal(slot.alignEnd, true);
  assert.equal(slot.edge, 10);
  assert.equal(slot.maxWidth, 120);
});

test('‹ › 는 전곡을 뺀 구간을 돌고, 전곡에서 › 는 첫 구간', () => {
  const order = [1, 2, 3];
  assert.equal(stepSector(order, 1, 1), 2);
  assert.equal(stepSector(order, 3, 1), 1);
  assert.equal(stepSector(order, 1, -1), 3);
  assert.equal(stepSector(order, 99, 1), 1);
  assert.equal(stepSector(order, 99, -1), 3);
  assert.equal(stepSector([], 1, 1), undefined);
});
