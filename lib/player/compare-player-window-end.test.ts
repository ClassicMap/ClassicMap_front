/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

import type { ComparePlayerMedia, ComparePlayerTrack } from '@/lib/player/compare-player-store';

/**
 * 띠 100~160초, 작품 50~300초, 원본 파일 하나(0초부터). 파일 0초가 원본 0초라 미디어 초 = 원본 초다
 */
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

describe('원본 파일: 창 끝에서 멈춘 뒤 다시 틀기', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;

  before(async () => {
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    // 웹에서 원본 파일 스위치를 켠 채로 본다(앱은 YouTube 방식 여부까지 봐서 시험이 번거롭다)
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
    // 비교 화면 자리에서 듣는 중: 작품 끝(창 끝)에서 멈춘다
    comparePlayer.reportSurface('slot');
  });

  test('작품 끝을 자연 재생으로 넘어 멈춘 뒤 ▶ 를 누르면 띠 시작으로 옮기고 튼다', () => {
    comparePlayer.select(track, { play: true, path: 'slot' });
    assert.equal(comparePlayer.getState().source?.kind, 'file');
    const calls: string[] = [];
    const handle: ComparePlayerMedia = {
      performanceId: 9,
      play: () => calls.push('play'),
      pause: () => calls.push('pause'),
      seek: (seconds) => calls.push(`seek:${seconds}`),
      applyVolume: () => undefined,
    };
    comparePlayer.registerMedia(handle);
    comparePlayer.reportPlaying(9, true);
    comparePlayer.reportProgress(9, 299.5, 400);
    comparePlayer.reportProgress(9, 300.25, 400);
    comparePlayer.reportPlaying(9, false);
    assert.equal(comparePlayer.getState().playing, false);
    calls.length = 0;
    comparePlayer.togglePlay();
    assert.deepEqual(calls, ['seek:100', 'play']);
    assert.equal(comparePlayer.getState().sourceSec, 100);
  });

  test('파일이 창 끝보다 먼저 끝나 끝 알림만 왔어도 ▶ 를 누르면 띠 시작으로 옮기고 튼다', () => {
    comparePlayer.select(track, { play: true, path: 'slot' });
    const calls: string[] = [];
    const handle: ComparePlayerMedia = {
      performanceId: 9,
      play: () => calls.push('play'),
      pause: () => calls.push('pause'),
      seek: (seconds) => calls.push(`seek:${seconds}`),
      applyVolume: () => undefined,
    };
    comparePlayer.registerMedia(handle);
    comparePlayer.reportPlaying(9, true);
    // 창 끝(작품 끝 300초)에 닿기 전에 파일이 끝났다
    comparePlayer.reportProgress(9, 299.5, 299.7);
    comparePlayer.reportProgress(9, 299.7, 299.7);
    comparePlayer.reportEnded(9);
    comparePlayer.reportPlaying(9, false);
    assert.equal(comparePlayer.getState().playing, false);
    calls.length = 0;
    comparePlayer.togglePlay();
    assert.deepEqual(calls, ['seek:100', 'play']);
    assert.equal(comparePlayer.getState().sourceSec, 100);
  });

  test('그 상태에서 다른 길로 play 만 불러도 띠 시작부터 튼다', () => {
    comparePlayer.select(track, { play: true, path: 'slot' });
    const calls: string[] = [];
    comparePlayer.registerMedia({
      performanceId: 9,
      play: () => calls.push('play'),
      pause: () => calls.push('pause'),
      seek: (seconds) => calls.push(`seek:${seconds}`),
      applyVolume: () => undefined,
    });
    comparePlayer.reportPlaying(9, true);
    comparePlayer.reportProgress(9, 299.5, 299.7);
    comparePlayer.reportProgress(9, 299.7, 299.7);
    comparePlayer.reportEnded(9);
    comparePlayer.reportPlaying(9, false);
    calls.length = 0;
    comparePlayer.play();
    assert.deepEqual(calls, ['seek:100', 'play']);
  });

  /** 비교 화면 자리에서 200초를 듣는 중으로 둔다 */
  function listening() {
    comparePlayer.select(track, { play: true, path: 'slot' });
    const calls: string[] = [];
    comparePlayer.registerMedia({
      performanceId: 9,
      play: () => calls.push('play'),
      pause: () => calls.push('pause'),
      seek: (seconds) => calls.push(`seek:${seconds}`),
      applyVolume: () => undefined,
    });
    comparePlayer.reportPlaying(9, true);
    comparePlayer.reportProgress(9, 200, 400);
    calls.length = 0;
    return calls;
  }

  test('막대를 맨 끝으로 옮기면 작품 끝에서 멈추고 그 뒤로 이어 가지 않는다', () => {
    const calls = listening();
    comparePlayer.seek(comparePlayer.getState().progress.duration);
    const landed = Number(calls[0]?.split(':')[1]);
    // 미디어는 옮긴 자리를 알린 뒤 이어 재생한다
    comparePlayer.reportProgress(9, landed, 400);
    comparePlayer.reportProgress(9, landed + 0.25, 400);
    assert.deepEqual(calls.slice(1), ['pause']);
    assert.equal(comparePlayer.getState().playing, false);
  });

  test('끝 5초 안에서 앞으로 건너뛰어도 작품 끝에서 멈춘다', () => {
    const calls = listening();
    comparePlayer.reportProgress(9, 297, 400);
    comparePlayer.seekBy(5);
    const landed = Number(calls[0]?.split(':')[1]);
    comparePlayer.reportProgress(9, landed, 400);
    comparePlayer.reportProgress(9, landed + 0.25, 400);
    assert.deepEqual(calls.slice(1), ['pause']);
  });

  test('멈춘 채 막대를 맨 끝에 놓고 ▶ 를 누르면 띠 시작부터 튼다', () => {
    const calls = listening();
    comparePlayer.reportPlaying(9, false);
    comparePlayer.seek(comparePlayer.getState().progress.duration);
    const landed = Number(calls[0]?.split(':')[1]);
    comparePlayer.reportProgress(9, landed, 400);
    comparePlayer.togglePlay();
    assert.deepEqual(calls.slice(1), ['seek:100', 'play']);
  });
});
