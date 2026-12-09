/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

import type { ComparePlayerTrack } from '@/lib/player/compare-player-store';

const SESSION_KEY = 'classicmap.player.session.v2';

const saved: ComparePlayerTrack = {
  performanceId: 7,
  pieceId: 70,
  composerId: 1,
  sectorId: 700,
  pieceTitle: '곡',
  sectorName: '구간',
  artistId: null,
  artistName: '연주자',
  artistImageUrl: null,
  durationSec: 60,
  startMs: 100_000,
  endMs: 160_000,
};

/** 웹 저장소 흉내 */
function fakeWindow(entries: Record<string, string>) {
  const values = new Map(Object.entries(entries));
  return {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    },
    addEventListener: () => undefined,
  };
}

describe('웹에서 저장된 재생 세션 되살리기', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;

  before(async () => {
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    // 스토어가 부르는 쿼리는 답이 없어 10분 gc 타이머를 남긴다. 시험에서는 타이머를 걸지 않는다
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    const scope = globalThis as Record<string, unknown>;
    scope.__TEST_PLATFORM_OS = 'web';
    // 띠 시작(100초)에서 30초 들은 자리
    scope.window = fakeWindow({
      [SESSION_KEY]: JSON.stringify({ current: saved, positions: [[7, 130]], playlist: null }),
    });
    scope.document = { addEventListener: () => undefined, visibilityState: 'visible' };
    // 웹은 상태를 만드는 중에 세션을 되살린다. 그 사이 상태를 읽으면(초기화 전 접근) 여기서 모듈이 죽는다
    ({ comparePlayer } = await import('@/lib/player/compare-player-store'));
  });

  test('모듈을 읽는 순간 지금 곡과 들은 자리를 되살린다', () => {
    const state = comparePlayer.getState();
    assert.equal(state.current?.performanceId, 7);
    assert.equal(state.restored, true);
    assert.equal(state.progress.current, 30);
    assert.equal(state.sourceSec, 130);
  });

  test('되살린 곡의 미디어 시작 위치는 클립 초다', () => {
    assert.equal(comparePlayer.mediaPositionFor(7), 30);
  });
});
