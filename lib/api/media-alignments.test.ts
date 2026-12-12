/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseMediaAlignments } from '@/lib/api/media-alignments';
import { WORK_PART_ID } from '@/lib/player/media-alignment';

const run = { referenceStartMs: 2000, positionsMs: [9000, 9400, 9900] };

function payload(source: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    pieceId: 75,
    method: 'chroma-dtw-chain-v1',
    stepMs: 500,
    parts: [
      {
        partId: 40501,
        referenceSourceId: 58,
        referenceStartMs: 2000,
        referenceEndMs: 3000,
        sources: [{ sourceId: 57, cost: 0.04, runs: [run], invalid: [], ...source }],
        ...extra,
      },
    ],
  };
}

test('정렬 지도를 읽는다', () => {
  const set = parseMediaAlignments(payload({}), 75);
  assert.equal(set.stepMs, 500);
  assert.equal(set.parts[0].sources[0].runs[0].positionsMs.length, 3);
});

test('줄어드는 조각·못 읽는 무효 구간은 원본째, 원본이 없는 악장은 악장째 뺀다', () => {
  assert.equal(
    parseMediaAlignments(payload({ runs: [{ ...run, positionsMs: [9000, 8000] }] }), 75).parts
      .length,
    0
  );
  assert.equal(
    parseMediaAlignments(payload({ invalid: [{ referenceStartMs: 1 }] }), 75).parts.length,
    0
  );
  assert.equal(parseMediaAlignments(payload({}, { referenceEndMs: 1000 }), 75).parts.length, 0);
});

test('간격이 없으면(지도 없음) 빈 지도', () => {
  assert.deepEqual(
    parseMediaAlignments({ pieceId: 71, method: null, stepMs: null, parts: [] }, 71),
    {
      pieceId: 71,
      stepMs: 0,
      parts: [],
    }
  );
});

test('단악장 곡의 작품 단위 지도(work)를 악장 id WORK_PART_ID 로 읽는다', () => {
  const work = {
    referenceSourceId: 456,
    referenceStartMs: 2000,
    referenceEndMs: 3000,
    sources: [{ sourceId: 453, cost: 0.04, runs: [run], invalid: [] }],
  };
  const set = parseMediaAlignments(
    { pieceId: 103, method: 'chroma-dtw-chain-v1', stepMs: 500, parts: [], work },
    103
  );
  assert.equal(set.parts.length, 0);
  assert.equal(set.work?.partId, WORK_PART_ID);
  assert.equal(set.work?.referenceSourceId, 456);
  assert.equal(set.work?.sources[0].sourceId, 453);
  // 모양이 틀리면 뺀다
  const broken = parseMediaAlignments(
    { stepMs: 500, parts: [], work: { ...work, sources: [] } },
    103
  );
  assert.equal(broken.work, undefined);
  // 악장 지도가 있으면 work 는 보지 않는다
  assert.equal(parseMediaAlignments({ ...payload({}), work }, 75).work, undefined);
  // 옛 서버(work 없음)
  assert.equal(parseMediaAlignments(payload({}), 75).work, undefined);
});
