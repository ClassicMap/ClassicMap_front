/// <reference types="node" />
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import type { ComparePlayerMedia, ComparePlayerTrack } from '@/lib/player/compare-player-store';

/** 띠 100~160초, 작품 50~300초, 원본 파일 하나(0초부터). 미디어 초 = 원본 초다 */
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

describe('원본 좌표로 옮기기(악장 막대·악장 칩)', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;
  const calls: string[] = [];
  const handle: ComparePlayerMedia = {
    performanceId: 9,
    play: () => calls.push('play'),
    pause: () => calls.push('pause'),
    seek: (seconds) => calls.push(`seek:${seconds}`),
    applyVolume: () => undefined,
  };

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

  test('띠 창(대기열)에서 띠 앞 악장으로 옮기면 작품 창으로 넓히고 그 자리로 간다', () => {
    comparePlayer.select(track, { play: true, path: 'list' });
    comparePlayer.registerMedia(handle);
    assert.equal(comparePlayer.getState().source?.window.kind, 'band');
    calls.length = 0;
    comparePlayer.seekToSource(60);
    const state = comparePlayer.getState();
    assert.deepEqual(state.source?.window, { fromSec: 50, toSec: 300, kind: 'work' });
    assert.equal(state.sourceSec, 60);
    assert.deepEqual(state.progress, { current: 10, duration: 250 });
    assert.deepEqual(calls, ['seek:60']);
  });

  test('띠 창에서 창 끝 뒤 악장으로 옮겨도 창 끝에 붙지 않고 그 자리로 간다', () => {
    comparePlayer.select(track, { play: true, path: 'list' });
    comparePlayer.registerMedia(handle);
    calls.length = 0;
    comparePlayer.seekToSource(250);
    assert.equal(comparePlayer.getState().sourceSec, 250);
    assert.equal(comparePlayer.getState().source?.window.toSec, 300);
    assert.deepEqual(calls, ['seek:250']);
  });

  test('띠 끝 뒤로 늘어난 창에서도 띠 앞 악장으로 간다(seekBy 로 띠 끝을 넘긴 뒤 칩)', () => {
    comparePlayer.select(track, { play: true, path: 'list' });
    comparePlayer.registerMedia(handle);
    // 띠 100~160초에서 60초 뒤로: 띠 끝을 넘겨 창이 {100, 300, work} 로 늘어난다
    comparePlayer.seekBy(60);
    assert.deepEqual(comparePlayer.getState().source?.window, {
      fromSec: 100,
      toSec: 300,
      kind: 'work',
    });
    calls.length = 0;
    comparePlayer.seekToSource(60);
    const state = comparePlayer.getState();
    assert.deepEqual(state.source?.window, { fromSec: 50, toSec: 300, kind: 'work' });
    assert.equal(state.sourceSec, 60);
    assert.deepEqual(calls, ['seek:60']);
  });

  test('작품 밖은 작품 범위로 자른다(끝은 끝 판정이 걸리게 조금 앞)', () => {
    comparePlayer.select(track, { play: true, path: 'slot' });
    comparePlayer.registerMedia(handle);
    comparePlayer.seekToSource(20);
    assert.equal(comparePlayer.getState().sourceSec, 50);
    comparePlayer.seekToSource(999);
    assert.equal(comparePlayer.getState().sourceSec, 299.9);
  });

  test('파일이 작품 전체를 덮지 않으면 넓히지 않고 창 처음에 멈춘다', () => {
    const partial: ComparePlayerTrack = {
      ...track,
      performanceId: 10,
      media: {
        ...track.media!,
        files: [
          { url: 'https://example.test/part.mp4', sourceStartMs: 90_000, sourceEndMs: 200_000 },
        ],
      },
    };
    comparePlayer.select(partial, { play: true, path: 'list' });
    assert.equal(comparePlayer.getState().source?.kind, 'file');
    comparePlayer.seekToSource(60);
    assert.equal(comparePlayer.getState().source?.window.kind, 'band');
    assert.equal(comparePlayer.getState().sourceSec, 100);
  });
});
