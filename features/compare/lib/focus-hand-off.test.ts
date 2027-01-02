/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, beforeEach, describe, test } from 'node:test';

import { handOffStart } from '@/features/compare/lib/focus-hand-off';
import type { ComparePlayerTrack } from '@/lib/player/compare-player-store';

const track = (performanceId: number): ComparePlayerTrack => ({
  performanceId,
  pieceId: 10,
  composerId: 1,
  sectorId: 100,
  pieceTitle: '곡',
  sectorName: '구간',
  artistId: null,
  artistName: '연주자',
  artistImageUrl: null,
  durationSec: 300,
  startMs: 100_000,
  endMs: 400_000,
});

describe('1:1 에서 나갈 때 이을 자리', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;
  const calls: string[] = [];

  before(async () => {
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    ({ comparePlayer } = await import('@/lib/player/compare-player-store'));
  });

  /** 앱 플레이어로 3분째를 듣는 중 */
  beforeEach(() => {
    comparePlayer.close();
    comparePlayer.select(track(1), { play: true });
    comparePlayer.registerMedia({
      performanceId: 1,
      play: () => calls.push('play'),
      pause: () => calls.push('pause'),
      seek: (seconds) => calls.push(`seek:${seconds}`),
      applyVolume: () => undefined,
    });
    comparePlayer.reportPlaying(1, true);
    comparePlayer.reportProgress(1, 180, 300);
    calls.length = 0;
  });

  test('1:1 영상이 실리기 전에 나가면 듣던 3분째를 그대로 잇는다', () => {
    comparePlayer.select(track(1), { play: true, path: 'slot', ...handOffStart(null, null, true) });
    assert.deepEqual(calls, ['seek:180', 'play']);
  });

  test('멈춘 채 들어갔다가 실리기 전에 나가도 그 자리에 멈춰 있다', () => {
    comparePlayer.select(track(1), {
      play: false,
      path: 'slot',
      ...handOffStart(null, null, false),
    });
    assert.deepEqual(calls, ['seek:180']);
  });

  test('실렸어도 아직 소리를 넘겨받는 중이면 앱 플레이어 자리를 잇는다', () => {
    // 1:1 영상은 실린 때의 175초에 서 있고 앱 플레이어는 180초까지 갔다
    comparePlayer.select(track(1), { play: true, path: 'slot', ...handOffStart(175, null, true) });
    assert.deepEqual(calls, ['seek:180', 'play']);
  });

  test('1:1 에서 듣던 쪽은 지금처럼 그 영상의 자리를 넘긴다', () => {
    comparePlayer.select(track(1), { play: true, path: 'slot', ...handOffStart(200, null, false) });
    assert.deepEqual(calls, ['seek:200', 'play']);
    // 전곡이면 악장 창 시작을 더한 원본 좌표
    assert.deepEqual(handOffStart(12, 500, false), { fromSourceSec: 512 });
    // 실린 뒤 손으로 처음에 둔 0초는 듣던 자리다
    assert.deepEqual(handOffStart(0, null, false), { startAt: 0 });
  });
});
