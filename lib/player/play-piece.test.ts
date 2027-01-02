/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, beforeEach, describe, test } from 'node:test';

import type { ComparePlayerTrack } from '@/lib/player/compare-player-store';

/** 작품 번호 n 의 구간은 n0, 연주는 n00 하나 */
const sectorOf = (pieceId: number) => ({
  id: pieceId * 10,
  pieceId,
  sectorName: '구간',
  readyPerformanceCount: 1,
});
const performanceOf = (pieceId: number) => ({
  id: pieceId * 100,
  sourceId: pieceId * 1000,
  pieceId,
  composerId: 1,
  sectorId: pieceId * 10,
  pieceTitle: `곡 ${pieceId}`,
  sectorName: '구간',
  clipStatus: 'ready',
  clipUrl: `https://example.test/${pieceId}.mp4`,
  startMs: 0,
  endMs: 60_000,
  credits: [],
  media: null,
});

const userTrack = (pieceId: number): ComparePlayerTrack => ({
  performanceId: pieceId * 100,
  pieceId,
  composerId: 1,
  sectorId: pieceId * 10,
  pieceTitle: '직접 고른 곡',
  sectorName: '구간',
  artistId: null,
  artistName: '연주자',
  artistImageUrl: null,
  durationSec: 60,
  startMs: 0,
  endMs: 60_000,
});

describe('카드 ▶ 의 늦은 응답', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;
  let playPiece: typeof import('@/lib/player/play-piece').playPiece;
  let playList: typeof import('@/lib/player/play-piece').playList;
  /** 작품별로 구간 응답을 붙잡아 두었다가 시험이 정한 때에 보낸다 */
  let waiting: Map<number, { answer: (value: unknown) => void; fail: (error: Error) => void }>;

  before(async () => {
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    queryClient.fetchQuery = ((options: { queryKey: readonly unknown[] }) => {
      const [scope, id] = options.queryKey as readonly [string, number];
      if (scope === 'sectors') return Promise.resolve([performanceOf(id / 10)]);
      return new Promise((answer, fail) => {
        if (scope === 'pieces') waiting.set(id, { answer, fail });
      });
    }) as unknown as typeof queryClient.fetchQuery;
    ({ comparePlayer } = await import('@/lib/player/compare-player-store'));
    ({ playPiece, playList } = await import('@/lib/player/play-piece'));
    comparePlayer.reportSurface('mini');
    comparePlayer.setAutoplay(false);
  });

  beforeEach(() => {
    comparePlayer.close();
    waiting = new Map();
  });

  const answer = (pieceId: number) => waiting.get(pieceId)?.answer([sectorOf(pieceId)]);
  const currentPiece = () => comparePlayer.getState().current?.pieceId ?? null;
  const item = (pieceId: number) => ({ pieceId, sectorId: pieceId * 10 });

  test('기다리는 동안 아무것도 안 하면 그 곡을 튼다', async () => {
    const pressed = playPiece(item(1));
    answer(1);
    assert.equal(await pressed, true);
    assert.equal(currentPiece(), 1);
    assert.equal(comparePlayer.getState().playIntent, 100);
  });

  test('A ▶ 뒤에 B ▶ 를 눌렀으면 늦게 온 A 가 B 와 B 의 목록을 덮지 않는다', async () => {
    const a = playPiece(item(1));
    const b = playPiece(item(2));
    answer(2);
    assert.equal(await b, true);
    answer(1);
    // 부른 쪽이 비교 화면을 열지 않게 true 를 돌려준다
    assert.equal(await a, true);
    assert.equal(currentPiece(), 2);
    assert.equal(comparePlayer.getState().playlist?.items[0]?.pieceId, 2);
  });

  test('기다리는 사이 다른 연주를 직접 고르면 그 연주가 남는다', async () => {
    const pressed = playPiece(item(1));
    comparePlayer.select(userTrack(3), { play: true });
    answer(1);
    assert.equal(await pressed, true);
    assert.equal(currentPiece(), 3);
  });

  test('기다리는 사이 재생 바를 닫으면 다시 뜨지 않는다', async () => {
    comparePlayer.select(userTrack(3), { play: true });
    const pressed = playList([item(1), item(2)], { shuffle: false });
    comparePlayer.close();
    answer(1);
    assert.equal(await pressed, true);
    assert.equal(currentPiece(), null);
  });

  test('기다리는 사이 다른 소리(장면 영상·1:1)를 틀면 뒤늦게 재생되지 않는다', async () => {
    const pressed = playPiece(item(1));
    comparePlayer.silence();
    answer(1);
    assert.equal(await pressed, true);
    assert.equal(currentPiece(), null);
  });

  test('버려진 누름은 실패해도 조용히 끝난다', async () => {
    const pressed = playPiece(item(1));
    comparePlayer.select(userTrack(3), { play: true });
    waiting.get(1)?.fail(new Error('끊긴 망'));
    assert.equal(await pressed, true);
  });

  test('틀 연주가 없거나 못 받으면 지금처럼 부른 쪽에 알린다', async () => {
    const none = playPiece(item(1));
    waiting.get(1)?.answer([]);
    assert.equal(await none, false);
    const failed = playPiece(item(2));
    waiting.get(2)?.fail(new Error('끊긴 망'));
    await assert.rejects(failed, /끊긴 망/);
  });

  test('기다리는 사이 듣던 곡이 끝나도 방금 누른 곡을 버리고 다음 곡으로 가지 않는다', async () => {
    comparePlayer.select(userTrack(3), {
      play: true,
      path: 'list',
      playlist: { kind: 'list', items: [item(3), item(4)], index: 0 },
    });
    comparePlayer.reportPlaying(300, true);
    // 앱이 다음 곡을 미리 정해 두려고 물어본 것은 세지 않는다
    waiting.clear();
    const pressed = playPiece(item(1));
    comparePlayer.reportEnded(300);
    assert.equal(waiting.has(4), false);
    answer(1);
    assert.equal(await pressed, true);
    assert.equal(currentPiece(), 1);
  });
});
