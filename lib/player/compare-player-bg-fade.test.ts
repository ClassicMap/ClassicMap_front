/// <reference types="node" />
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';

import type { ComparePlayerMedia, ComparePlayerTrack } from '@/lib/player/compare-player-store';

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
  durationSec: 60,
  startMs: 100_000,
  endMs: 160_000,
});

/** 앱 플레이어 흉내: 건 소리만 적는다 */
function fakeMedia(performanceId: number) {
  const volumes: number[] = [];
  const handle: ComparePlayerMedia = {
    performanceId,
    play: () => undefined,
    pause: () => undefined,
    seek: () => undefined,
    applyVolume: (volume) => volumes.push(volume),
  };
  return { handle, volumes };
}

describe('스위치를 끈 동안 클립 끝 페이드(앱 백그라운드)', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;
  let AppState: { currentState: string; __emit: (next: string) => void };
  let nextId = 1;

  before(async () => {
    // 자동 재생·차례 목록 요청은 답하지 않는다(시험은 지금 곡만 본다)
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    ({ AppState } = (await import('react-native')) as unknown as {
      AppState: { currentState: string; __emit: (next: string) => void };
    });
    ({ comparePlayer } = await import('@/lib/player/compare-player-store'));
    // 미니 플레이어로 듣는 중이고 자동 재생이 켜져 있다: 클립이 끝나면 다음 곡으로 넘어간다
    comparePlayer.reportSurface('mini');
    comparePlayer.setAutoplay(true);
  });

  after(() => {
    // 끝 페이드 타이머가 남아 시험 프로세스를 붙잡지 않게 닫는다
    AppState.__emit('active');
    comparePlayer.close();
  });

  /** 60초 클립을 골라 미디어를 붙이고 50초까지 재생한다 */
  function start() {
    const id = nextId;
    nextId += 1;
    comparePlayer.select(track(id), { play: true });
    const media = fakeMedia(id);
    comparePlayer.registerMedia(media.handle);
    comparePlayer.reportPlaying(id, true);
    comparePlayer.reportProgress(id, 50, 60);
    media.volumes.length = 0;
    return { id, volumes: media.volumes };
  }

  beforeEach(() => {
    AppState.__emit('active');
    comparePlayer.close();
  });

  test('앞에서는 클립 끝 2초를 줄인다', () => {
    const { id, volumes } = start();
    comparePlayer.reportProgress(id, 57.75, 60);
    comparePlayer.reportProgress(id, 59, 60);
    assert.ok(volumes.length > 0);
    assert.ok(Math.abs(volumes.at(-1)! - 0.25) < 1e-9);
  });

  test('백그라운드에서는 줄이지 않는다(main 과 같다)', () => {
    const { id, volumes } = start();
    AppState.currentState = 'background';
    comparePlayer.reportProgress(id, 57.75, 60);
    comparePlayer.reportProgress(id, 59, 60);
    comparePlayer.reportProgress(id, 59.75, 60);
    assert.ok(volumes.every((volume) => volume === 1));
  });

  test('줄이는 중에 백그라운드로 가면 그 순간 원래 소리로 되돌린다', () => {
    const { id, volumes } = start();
    comparePlayer.reportProgress(id, 57.75, 60);
    comparePlayer.reportProgress(id, 59, 60);
    assert.ok(volumes.at(-1)! < 1);
    const before = volumes.length;
    // 진행 알림 없이 앱 상태만 바뀐다
    AppState.__emit('background');
    assert.equal(volumes.length, before + 1);
    assert.equal(volumes.at(-1), 1);
  });

  test('iOS 의 inactive(제어 센터 등)로는 되돌리지 않는다', () => {
    const { id, volumes } = start();
    comparePlayer.reportProgress(id, 57.75, 60);
    comparePlayer.reportProgress(id, 59, 60);
    const before = volumes.length;
    AppState.__emit('inactive');
    assert.equal(volumes.length, before);
  });
});
