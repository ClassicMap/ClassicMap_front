/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, beforeEach, describe, test } from 'node:test';

import type { ComparePlayerMedia, ComparePlayerTrack } from '@/lib/player/compare-player-store';

const track = (performanceId: number, startMs: number): ComparePlayerTrack => ({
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
  startMs,
  endMs: startMs + 60_000,
});

/** 앱 플레이어 흉내: 받은 명령만 적는다(끝에서 play 를 받아도 스스로 처음으로 돌아가지 않는다) */
function fakeMedia(performanceId: number) {
  const calls: string[] = [];
  const handle: ComparePlayerMedia = {
    performanceId,
    play: () => calls.push('play'),
    pause: () => calls.push('pause'),
    seek: (seconds) => calls.push(`seek:${seconds}`),
    applyVolume: () => undefined,
  };
  return { handle, calls };
}

describe('끝난 곡 다시 틀기', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;
  let nextId = 1;

  before(async () => {
    // 자동 재생·차례 목록 요청은 답하지 않는다(시험은 지금 곡만 본다)
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    // 스토어가 부르는 쿼리는 답이 없어 10분 gc 타이머를 남기고, 그 타이머가 시험 프로세스를 붙잡는다. 시험에서는 타이머를 걸지 않는다
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    ({ comparePlayer } = await import('@/lib/player/compare-player-store'));
    // 비교 화면 자리에서 듣는 중: 끝나면 다음 곡으로 넘어가지 않고 그 자리에서 멈춘다
    comparePlayer.reportSurface('slot');
  });

  /** 띠가 100초에서 시작하는 연주를 골라 미디어를 붙이고 재생 중으로 둔다 */
  function start() {
    const id = nextId;
    nextId += 1;
    comparePlayer.select(track(id, 100_000), { play: true });
    const media = fakeMedia(id);
    comparePlayer.registerMedia(media.handle);
    comparePlayer.reportPlaying(id, true);
    comparePlayer.reportProgress(id, 10, 60);
    media.calls.length = 0;
    return { id, calls: media.calls };
  }

  beforeEach(() => comparePlayer.close());

  test('끝까지 재생된 뒤 ▶ 를 누르면 띠 시작(클립 0초)으로 옮기고 튼다', () => {
    const { id, calls } = start();
    comparePlayer.reportProgress(id, 59.9, 60);
    comparePlayer.reportEnded(id);
    comparePlayer.reportPlaying(id, false);
    assert.equal(comparePlayer.togglePlay(), true);
    assert.deepEqual(calls, ['seek:0', 'play']);
    assert.equal(comparePlayer.getState().progress.current, 0);
  });

  test('끝 알림을 못 받았어도 위치가 끝 근처면 처음부터 튼다', () => {
    const { id, calls } = start();
    comparePlayer.reportProgress(id, 59.5, 60);
    comparePlayer.reportPlaying(id, false);
    comparePlayer.togglePlay();
    assert.deepEqual(calls, ['seek:0', 'play']);
  });

  test('같은 연주 줄을 다시 고르면(처음부터 경로) 처음으로 옮기고 튼다', () => {
    const { id, calls } = start();
    comparePlayer.reportProgress(id, 60, 60);
    comparePlayer.reportEnded(id);
    comparePlayer.reportPlaying(id, false);
    comparePlayer.select(track(id, 100_000), { play: true });
    assert.deepEqual(calls, ['seek:0', 'play']);
  });

  test('중간에 멈춘 곡은 그 자리에서 잇는다', () => {
    const { id, calls } = start();
    comparePlayer.reportProgress(id, 30, 60);
    comparePlayer.togglePlay();
    comparePlayer.reportPlaying(id, false);
    comparePlayer.togglePlay();
    assert.deepEqual(calls, ['pause', 'play']);
  });

  test('끝난 뒤 손으로 옮겼으면 옮긴 자리에서 튼다', () => {
    const { id, calls } = start();
    comparePlayer.reportProgress(id, 60, 60);
    comparePlayer.reportEnded(id);
    comparePlayer.reportPlaying(id, false);
    comparePlayer.seek(20);
    comparePlayer.togglePlay();
    assert.deepEqual(calls, ['seek:20', 'play']);
  });

  test('끝난 뒤 잠금 화면 등에서 다시 재생됐으면 중간에서 멈췄다 틀 때 그 자리에서 잇는다', () => {
    const { id, calls } = start();
    comparePlayer.reportProgress(id, 60, 60);
    comparePlayer.reportEnded(id);
    comparePlayer.reportPlaying(id, false);
    // 플레이어가 스스로 처음부터 다시 튼다(스토어를 거치지 않음)
    comparePlayer.reportPlaying(id, true);
    comparePlayer.reportProgress(id, 30, 60);
    comparePlayer.togglePlay();
    comparePlayer.reportPlaying(id, false);
    comparePlayer.togglePlay();
    assert.deepEqual(calls, ['pause', 'play']);
  });

  test('끝난 뒤 멈춘 채 늦게 온 위치 알림은 끝 표시를 지우지 않는다', () => {
    const { id, calls } = start();
    comparePlayer.reportProgress(id, 60, 60);
    comparePlayer.reportEnded(id);
    comparePlayer.reportPlaying(id, false);
    comparePlayer.reportProgress(id, 58, 60);
    comparePlayer.togglePlay();
    assert.deepEqual(calls, ['seek:0', 'play']);
  });

  test('3초 넘게 들은 뒤 이전 버튼은 띠 시작으로 돌린다', () => {
    const { id, calls } = start();
    comparePlayer.reportProgress(id, 30, 60);
    comparePlayer.previous();
    assert.deepEqual(calls, ['seek:0']);
  });
});
