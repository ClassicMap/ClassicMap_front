/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

// 스텁 저장소(scripts/test/stubs/async-storage.mjs)를 스토어보다 먼저 채운다
// @ts-expect-error 시험 고리가 바꿔 끼우는 스텁이라 타입이 없다
import { store as storage } from '@react-native-async-storage/async-storage';
import type { ComparePlayerTrack } from '@/lib/player/compare-player-store';

const SESSION_KEY = 'classicmap.player.session.v2';

const track = (performanceId: number, sectorId: number, startMs: number): ComparePlayerTrack => ({
  performanceId,
  pieceId: sectorId,
  composerId: 1,
  sectorId,
  pieceTitle: '곡',
  sectorName: '구간',
  artistId: null,
  artistName: '연주자',
  artistImageUrl: null,
  durationSec: 60,
  startMs,
  endMs: startMs + 60_000,
});

const saved = track(1, 10, 100_000);

/** 지금 저장소에 적힌 세션의 지금 곡 */
function storedCurrent(): number | null {
  const raw = storage.get(SESSION_KEY) as string | undefined;
  if (!raw) return null;
  const session = JSON.parse(raw) as { current: ComparePlayerTrack | null };
  return session.current?.performanceId ?? null;
}

describe('재생 세션 저장', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;

  before(async () => {
    // 자동 재생·차례 목록 요청은 답하지 않는다(시험은 저장만 본다)
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    // 스토어가 부르는 쿼리는 답이 없어 10분 gc 타이머를 남기고, 그 타이머가 시험 프로세스를 붙잡는다. 시험에서는 타이머를 걸지 않는다
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    // 되살릴 곡은 들은 위치가 없다(처음이거나 끝까지 들음). 떠날 때 적을 위치가 없어야 이 경우가 드러난다
    storage.set(SESSION_KEY, JSON.stringify({ current: saved, positions: [], playlist: null }));
    ({ comparePlayer } = await import('@/lib/player/compare-player-store'));
    // 네이티브는 켜진 뒤 비동기로 되살린다
    for (let tries = 0; tries < 20 && comparePlayer.getState().current === null; tries += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(comparePlayer.getState().current?.performanceId, 1);
  });

  test('되살린 직후 처음부터 트는 곡을 고르면 바로 적는다(기다리는 사이 새로고침해도 옛 곡으로 안 돌아간다)', () => {
    comparePlayer.select(track(2, 20, 50_000), { play: true });
    assert.equal(storedCurrent(), 2);
  });

  test('✕로 닫은 뒤 처음부터 트는 곡을 고르면 바로 적는다', () => {
    comparePlayer.close();
    assert.equal(storedCurrent(), null);
    comparePlayer.select(track(3, 30, 0), { play: true });
    assert.equal(storedCurrent(), 3);
  });
});
