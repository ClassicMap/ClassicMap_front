import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fullPieceTargetOf, shownLengthMs } from '@/lib/data/shown-length';
import type { MediaPart, PerformanceMedia } from '@/types/models';

const part: MediaPart = {
  partId: 1,
  ordinal: 1,
  number: 'I',
  label: null,
  labelEn: null,
  startMs: 9_000,
  endMs: 443_300,
  attaccaIn: false,
  confidence: 'high',
};

function media(overrides: Partial<PerformanceMedia> = {}): PerformanceMedia {
  return {
    profile: 'v2-fs720',
    files: [
      {
        url: 'https://example.test/a.mp4',
        sourceStartMs: 0,
        sourceEndMs: 1_898_881,
        sizeBytes: null,
      },
    ],
    highlight: { startMs: 9_000, endMs: 67_000 },
    work: { startMs: 9_000, endMs: 1_858_800 },
    part,
    parts: [part],
    loudness: null,
    ...overrides,
  };
}

const band = { startMs: 9_000, endMs: 67_000 };

test('원본 파일로 틀면 띠가 든 악장 길이', () => {
  assert.equal(shownLengthMs({ ...band, media: media() }, true), 434_300);
});

test('악장을 모르면 작품 길이', () => {
  assert.equal(shownLengthMs({ ...band, media: media({ part: null }) }, true), 1_849_800);
});

test('스위치를 끈 동안은 하이라이트 길이', () => {
  assert.equal(shownLengthMs({ ...band, media: media() }, false), 58_000);
});

test('media 가 없거나 파일 하나가 작품을 덮지 못하면 하이라이트 길이', () => {
  assert.equal(shownLengthMs({ ...band, media: null }, true), 58_000);
  const short = media({
    files: [
      {
        url: 'https://example.test/a.mp4',
        sourceStartMs: 0,
        sourceEndMs: 500_000,
        sizeBytes: null,
      },
    ],
  });
  assert.equal(shownLengthMs({ ...band, media: short }, true), 58_000);
});

test('「전곡 듣기」는 지금 연주에 전곡이 없으면 후보 중 전곡 있는 첫 연주를 고른다', () => {
  const highlightOnly = { id: 1, media: null };
  const full = { id: 2, media: media() };
  const alsoFull = { id: 3, media: media() };
  const candidates = [highlightOnly, full, alsoFull];
  assert.equal(fullPieceTargetOf(highlightOnly, candidates, true)?.performance.id, 2);
  assert.equal(fullPieceTargetOf(alsoFull, candidates, true)?.performance.id, 3);
  assert.equal(fullPieceTargetOf(undefined, candidates, true)?.performance.id, 2);
  assert.equal(fullPieceTargetOf(highlightOnly, [highlightOnly], true), null);
  assert.equal(fullPieceTargetOf(full, candidates, false), null);
});
