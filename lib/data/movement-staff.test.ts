import assert from 'node:assert/strict';
import { test } from 'node:test';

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

/** 작품 0~1000초, 악장 넷(사이에 쉼) */
const media = {
  work: { startMs: 0, endMs: 1_000_000 },
  parts: [
    part(1, 0, 200_000),
    part(2, 250_000, 500_000),
    part(3, 500_000, 700_000),
    part(4, 700_000, 1_000_000),
  ],
};

test('악장마다 칸, 구간은 악장 id 로 붙이고 띠는 칸 안에 남긴다', () => {
  const layout = placeMovements(
    media,
    [
      { id: 10, partId: 1, band: { startMs: 0, endMs: 60_000 } },
      { id: 20, partId: 2, band: { startMs: 300_000, endMs: 400_000 } },
    ],
    20
  );
  assert.ok(layout);
  assert.deepEqual(
    layout.cells.map((cell) => [cell.partId, cell.leftPercent, cell.widthPercent, cell.sectorId]),
    [
      [1, 0, 20, 10],
      [2, 25, 25, 20],
      [3, 50, 20, null],
      [4, 70, 30, null],
    ]
  );
  assert.deepEqual(layout.bands, [
    { sectorId: 10, leftPercent: 0, widthPercent: 6 },
    { sectorId: 20, leftPercent: 30, widthPercent: 10 },
  ]);
  assert.equal(layout.activePartId, 2);
});

test('악장 id 를 모르면 띠가 든 악장, 같은 악장의 둘째 구간은 띠로만 고른다', () => {
  const layout = placeMovements(
    media,
    [
      { id: 30, partId: null, band: { startMs: 550_000, endMs: 600_000 } },
      { id: 31, partId: 3, band: { startMs: 650_000, endMs: 690_000 } },
      { id: 40, partId: 99, band: null },
    ],
    31
  );
  assert.ok(layout);
  assert.equal(layout.cells[2].sectorId, 30);
  assert.equal(layout.activePartId, 3);
  assert.deepEqual(
    layout.bands.map((band) => band.sectorId),
    [30, 31]
  );
});

test('악장이 둘 미만이거나 작품 길이가 없으면 그리지 않는다', () => {
  assert.equal(placeMovements({ ...media, parts: [part(1, 0, 1_000_000)] }, [], undefined), null);
  assert.equal(
    placeMovements({ work: { startMs: 5, endMs: 5 }, parts: media.parts }, [], undefined),
    null
  );
});
