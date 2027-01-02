/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, beforeEach, describe, test } from 'node:test';

import type { ComparePlayerMedia, ComparePlayerTrack } from '@/lib/player/compare-player-store';

const track = (performanceId: number): ComparePlayerTrack => ({
  performanceId,
  pieceId: performanceId * 10,
  composerId: 1,
  sectorId: performanceId * 100,
  pieceTitle: '곡',
  sectorName: '구간',
  artistId: null,
  artistName: '연주자',
  artistImageUrl: null,
  durationSec: 60,
  startMs: 100_000,
  endMs: 160_000,
});

/**
 * 미디어 호스트 흉내. 싣는 동안은 멈춤·재생을 알리지 않고(웹은 주소를 바꿀 때 pause 알림이 없고, 앱은 버린다),
 * 다 실리면(`ready`) 재생 의도를 보고 튼다
 */
function fakeHost(player: typeof import('@/lib/player/compare-player-store').comparePlayer) {
  return (performanceId: number) => {
    const calls: string[] = [];
    const handle: ComparePlayerMedia = {
      performanceId,
      play: () => calls.push('play'),
      pause: () => calls.push('pause'),
      seek: (seconds) => calls.push(`seek:${seconds}`),
      applyVolume: () => undefined,
    };
    player.registerMedia(handle);
    return {
      calls,
      ready: () => {
        player.reportProgress(performanceId, 0, 60);
        if (!player.consumePlayIntent(performanceId)) return;
        handle.play();
        player.reportPlaying(performanceId, true);
      },
    };
  };
}

describe('싣는 중에 멈추기', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;
  let attach: ReturnType<typeof fakeHost>;
  let nextId = 1;

  before(async () => {
    // 자동 재생·차례 목록 요청은 답하지 않는다(시험은 지금 곡만 본다)
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    ({ comparePlayer } = await import('@/lib/player/compare-player-store'));
    attach = fakeHost(comparePlayer);
  });

  beforeEach(() => comparePlayer.close());

  /** 한 곡을 듣다가 다른 연주를 골라 아직 싣는 중인 상태 */
  function switching() {
    const first = nextId;
    nextId += 2;
    comparePlayer.select(track(first), { play: true });
    attach(first).ready();
    assert.equal(comparePlayer.getState().playing, true);
    comparePlayer.select(track(first + 1), { play: true });
    return { id: first + 1, host: attach(first + 1) };
  }

  test('듣다가 다른 연주를 골라 싣는 중에 일시정지를 누르면 다 실려도 소리가 나지 않는다', () => {
    const { host } = switching();
    assert.equal(comparePlayer.togglePlay(), true);
    assert.equal(comparePlayer.getState().playing, false);
    host.ready();
    assert.deepEqual(host.calls, ['pause']);
    assert.equal(comparePlayer.getState().playing, false);
  });

  test('싣는 중에 멈췄다가 다시 ▶ 를 누르면 튼다', () => {
    const { host } = switching();
    comparePlayer.togglePlay();
    comparePlayer.togglePlay();
    assert.deepEqual(host.calls, ['pause', 'play']);
  });

  test('1:1 이 넘겨받으며 멈춘 뒤 늦게 실린 영상은 따로 울리지 않는다', () => {
    const id = nextId;
    nextId += 1;
    comparePlayer.select(track(id), { play: true });
    const host = attach(id);
    comparePlayer.setFocus({ a: id, b: id + 1000 });
    // 1:1 영상이 먼저 소리를 냈거나 넘겨받기 제한 시간이 지났다
    comparePlayer.pause();
    host.ready();
    comparePlayer.setFocus(null);
    assert.deepEqual(host.calls, ['pause']);
  });

  test('고른 곡을 못 받으면 「재생 중」이 내려가고, 다시 누르면 멈춤이 아니라 틀기가 간다', () => {
    const { id, host } = switching();
    assert.equal(comparePlayer.getState().playing, true);
    comparePlayer.reportFailed(id);
    assert.equal(comparePlayer.getState().playing, false);
    comparePlayer.togglePlay();
    assert.deepEqual(host.calls, ['play']);
  });

  test('싣기를 마친 곡은 지금처럼 미디어가 멈춤을 알릴 때 멈춤이 된다', () => {
    const id = nextId;
    nextId += 1;
    comparePlayer.select(track(id), { play: true });
    const host = attach(id);
    host.ready();
    comparePlayer.togglePlay();
    assert.deepEqual(host.calls, ['play', 'pause']);
    assert.equal(comparePlayer.getState().playing, true);
    comparePlayer.reportPlaying(id, false);
    assert.equal(comparePlayer.getState().playing, false);
  });
});
