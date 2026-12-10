/// <reference types="node" />
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import type { ComparePlayerMedia, ComparePlayerTrack } from '@/lib/player/compare-player-store';

/**
 * 띠 100~160초, 작품 50~300초, 원본 파일 하나(0초부터). 띠 시작이 작품 시작과 다르다
 * (띠가 작품 처음에 붙은 구간이면 「작품 처음부터」가 띠 시작과 같아 잘못 틀어도 맞아 보인다)
 */
const track: ComparePlayerTrack = {
  performanceId: 30,
  pieceId: 91,
  composerId: 1,
  sectorId: 910,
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

describe('원본 좌표로 시작 자리 고르기(fromSourceSec)', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;
  const calls: string[] = [];
  const handle = (performanceId: number): ComparePlayerMedia => ({
    performanceId,
    play: () => calls.push('play'),
    pause: () => calls.push('pause'),
    seek: (seconds) => calls.push(`seek:${seconds}`),
    applyVolume: () => undefined,
  });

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

  test('기억해 둔 자리가 있어도 작품 처음부터 작품 창으로 튼다', () => {
    // 띠 창(대기열)으로 듣다 130초에서 떠나 자리를 남긴다
    comparePlayer.select(track, { play: true, path: 'list' });
    comparePlayer.registerMedia(handle(track.performanceId));
    comparePlayer.reportPlaying(track.performanceId, true);
    for (let sec = 100; sec <= 130; sec += 0.5)
      comparePlayer.reportProgress(track.performanceId, sec, 400);
    assert.equal(comparePlayer.getState().source?.window.kind, 'band');

    calls.length = 0;
    comparePlayer.select(track, { play: true, path: 'slot', fromSourceSec: 50 });
    const state = comparePlayer.getState();
    assert.equal(state.source?.kind, 'file');
    assert.deepEqual(state.source?.window, { fromSec: 50, toSec: 300, kind: 'work' });
    assert.equal(state.sourceSec, 50);
    // 같은 파일이 붙어 있어 다시 싣지 않고 옮겨 튼다
    assert.deepEqual(calls, ['seek:50', 'play']);
  });

  test('띠 앞·뒤 자리도 창 안이면 그 자리, 창 밖이면 시작 위치 규칙', () => {
    const other = { ...track, performanceId: 31 };
    comparePlayer.select(other, { play: true, path: 'slot', fromSourceSec: 220 });
    assert.equal(comparePlayer.getState().sourceSec, 220);
    comparePlayer.select(other, { play: true, path: 'slot', fromSourceSec: 20 });
    // 작품 앞(창 밖)이면 slot 시작 규칙: 기억해 둔 자리(220초)
    assert.equal(comparePlayer.getState().sourceSec, 220);
  });

  test('원본 파일이 없으면(클립) 띠 안 자리만 쓰고 밖이면 클립 처음', () => {
    const clip = { ...track, performanceId: 32, media: null };
    comparePlayer.select(clip, { play: true, path: 'slot', fromSourceSec: 130 });
    assert.equal(comparePlayer.getState().source?.kind, 'clip');
    assert.equal(comparePlayer.getState().sourceSec, 130);
    comparePlayer.select(
      { ...clip, performanceId: 33 },
      {
        play: true,
        path: 'slot',
        fromSourceSec: 60,
      }
    );
    assert.equal(comparePlayer.getState().sourceSec, 100);
  });
});
