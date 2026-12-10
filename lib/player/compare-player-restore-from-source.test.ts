/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

import type { ComparePlayerTrack } from '@/lib/player/compare-player-store';

const SESSION_KEY = 'classicmap.player.session.v2';

/** 띠 100~160초, 작품 50~300초, 원본 파일 하나(0초부터). 띠 시작이 작품 시작과 다르다 */
const saved: ComparePlayerTrack = {
  performanceId: 8,
  pieceId: 80,
  composerId: 1,
  sectorId: 800,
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

describe('되살린 곡(클립)을 원본 좌표 자리로 다시 고르기', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;

  before(async () => {
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    process.env.EXPO_PUBLIC_FULL_MEDIA = 'on';
    const scope = globalThis as Record<string, unknown>;
    scope.__TEST_PLATFORM_OS = 'web';
    const values = new Map([
      [SESSION_KEY, JSON.stringify({ current: saved, positions: [[8, 130]], playlist: null })],
    ]);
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

  test('되살린 곡은 클립이다', () => {
    const state = comparePlayer.getState();
    assert.equal(state.restored, true);
    assert.equal(state.source?.kind, 'clip');
  });

  test('「전곡 듣기」: 같은 곡이어도 원본 파일 작품 창으로 작품 처음부터', () => {
    comparePlayer.select(saved, { play: true, path: 'slot', fromSourceSec: 50 });
    const state = comparePlayer.getState();
    assert.equal(state.source?.kind, 'file');
    assert.deepEqual(state.source?.window, { fromSec: 50, toSec: 300, kind: 'work' });
    assert.equal(state.sourceSec, 50);
  });

  test('악장 곡선 누르기: 띠 밖 작품 안 자리', () => {
    comparePlayer.select(saved, { play: true, path: 'slot', fromSourceSec: 220 });
    const state = comparePlayer.getState();
    assert.equal(state.source?.kind, 'file');
    assert.equal(state.sourceSec, 220);
  });
});
