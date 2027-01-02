/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

describe('연주자 화면 작품 카드 ▶', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;
  let playArtistPiece: typeof import('@/features/artist/lib/artist-playlist').playArtistPiece;
  /** 붙잡아 둔 구간 응답을 보낸다 */
  let answer: (value: unknown) => void = () => undefined;

  before(async () => {
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    queryClient.fetchQuery = ((options: { queryKey: readonly unknown[] }) => {
      if (options.queryKey[0] === 'sectors')
        return Promise.resolve([
          {
            id: 100,
            pieceId: 1,
            composerId: 1,
            sectorId: 10,
            pieceTitle: '곡',
            sectorName: '구간',
            clipStatus: 'ready',
            clipUrl: 'https://example.test/1.mp4',
            startMs: 0,
            endMs: 60_000,
            credits: [],
            media: null,
          },
        ]);
      return new Promise((resolve) => {
        answer = resolve;
      });
    }) as unknown as typeof queryClient.fetchQuery;
    ({ comparePlayer } = await import('@/lib/player/compare-player-store'));
    ({ playArtistPiece } = await import('@/features/artist/lib/artist-playlist'));
    comparePlayer.setAutoplay(false);
  });

  const items = [{ pieceId: 1, sectorId: 10 }];
  const sectors = [{ id: 10, pieceId: 1, sectorName: '구간', readyPerformanceCount: 1 }];

  test('답을 기다리는 사이 닫으면 늦게 온 답이 다시 틀지 않는다', async () => {
    const pressed = playArtistPiece(items, 1, '목록');
    comparePlayer.close();
    answer(sectors);
    assert.equal(await pressed, true);
    assert.equal(comparePlayer.getState().current, null);
  });

  test('그대로 기다리면 그 연주를 목록과 함께 튼다', async () => {
    const pressed = playArtistPiece(items, 1, '목록');
    answer(sectors);
    assert.equal(await pressed, true);
    assert.equal(comparePlayer.getState().current?.performanceId, 100);
    assert.equal(comparePlayer.getState().playlist?.name, '목록');
  });
});
