/// <reference types="node" />
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import type { ComparePlayerMedia, ComparePlayerTrack } from '@/lib/player/compare-player-store';

/** 원본 파일이 있는 연주(띠 100~160초, 작품 50~300초) */
const track: ComparePlayerTrack = {
  performanceId: 9,
  pieceId: 90,
  composerId: 1,
  sectorId: 900,
  pieceTitle: '곡',
  sectorName: '구간',
  artistId: null,
  artistName: '연주자',
  artistImageUrl: null,
  durationSec: 60,
  startMs: 100_000,
  endMs: 160_000,
  media: {
    files: [{ url: 'https://example.test/full.mp4', sourceStartMs: 0, sourceEndMs: 400_000 }],
    band: { startMs: 100_000, endMs: 160_000 },
    work: { startMs: 50_000, endMs: 300_000 },
    part: null,
    parts: [],
  },
};

describe('원본 파일 로딩 표시(스토어)', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;

  before(async () => {
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    process.env.EXPO_PUBLIC_FULL_MEDIA = 'on';
    const scope = globalThis as Record<string, unknown>;
    scope.__TEST_PLATFORM_OS = 'web';
    const values = new Map<string, string>();
    scope.window = {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
        removeItem: (key: string) => void values.delete(key),
      },
      addEventListener: () => undefined,
    };
    scope.document = { addEventListener: () => undefined, visibilityState: 'visible' };
    ({ comparePlayer } = await import('@/lib/player/compare-player-store'));
  });

  after(() => comparePlayer.close());

  test('원본 파일이면 기다리는 연주를 적고, 다시 틀 수 있으면 지운다', () => {
    comparePlayer.select(track, { play: true, path: 'list' });
    comparePlayer.reportBuffering(9, true);
    assert.equal(comparePlayer.getState().bufferingId, 9);
    comparePlayer.reportBuffering(9, false);
    assert.equal(comparePlayer.getState().bufferingId, null);
  });

  test('클립이면 적지 않는다(스위치를 끈 화면 그대로)', () => {
    comparePlayer.select({ ...track, performanceId: 11, media: null }, { play: true });
    assert.equal(comparePlayer.getState().source?.kind, 'clip');
    comparePlayer.reportBuffering(11, true);
    assert.equal(comparePlayer.getState().bufferingId, null);
  });

  test('지금 곡이 아닌 연주의 알림은 받지 않고, 곡이 바뀌면 옛 값은 지금 곡과 맞지 않는다', () => {
    comparePlayer.select(track, { play: true, path: 'list' });
    comparePlayer.reportBuffering(9, true);
    comparePlayer.select({ ...track, performanceId: 12 }, { play: true, path: 'list' });
    comparePlayer.reportBuffering(9, false);
    const state = comparePlayer.getState();
    assert.notEqual(state.bufferingId, state.current?.performanceId);
  });
});
