/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { ComparisonAPI } from '@/lib/api/comparisons';

const realFetch = globalThis.fetch;

/** 다음 요청에 이 본문을 돌려준다 */
function respond(body: unknown) {
  globalThis.fetch = async () =>
    new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

function performance(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 1,
    sourceId: 10,
    sectorId: 100,
    pieceId: 1000,
    pieceTitle: '피아노 협주곡 1번',
    composerId: 7,
    composerName: '쇼팽',
    sectorName: '1악장',
    startMs: 0,
    endMs: 150_000,
    clipStatus: 'ready',
    clipUrl: 'https://clips.example/1.mp4',
    videoId: 'abcdefghijk',
    credits: [
      {
        artistId: 5,
        artistName: '조성진',
        role: 'soloist',
        isPrimary: true,
        displayOrder: 0,
      },
    ],
    ...overrides,
  };
}

describe('구간 연주 목록', () => {
  test('10분(600초)이 넘는 항목도 읽는다', async () => {
    respond([performance({ id: 1, endMs: 601_000 }), performance({ id: 2, endMs: 1_800_000 })]);
    const items = await ComparisonAPI.getSectorPerformances(100);
    assert.deepEqual(
      items?.map((item) => [item.id, item.endMs]),
      [
        [1, 601_000],
        [2, 1_800_000],
      ]
    );
  });

  test('시작이 끝보다 늦거나 같은 항목은 버린다', async () => {
    respond([performance({ id: 1, startMs: 5_000, endMs: 5_000 }), performance({ id: 2 })]);
    const items = await ComparisonAPI.getSectorPerformances(100);
    assert.deepEqual(
      items?.map((item) => item.id),
      [2]
    );
  });

  test('모르는 clipStatus 는 그 항목만 버린다', async () => {
    respond([
      performance({ id: 1, clipStatus: 'transcoding' }),
      performance({ id: 2 }),
      performance({ id: 3, clipStatus: 'pending' }),
    ]);
    const items = await ComparisonAPI.getSectorPerformances(100);
    assert.deepEqual(
      items?.map((item) => [item.id, item.clipStatus]),
      [
        [2, 'ready'],
        [3, 'pending'],
      ]
    );
  });

  test('깨진 항목 하나가 섞여도 나머지는 보인다', async () => {
    respond([
      performance({ id: 1 }),
      null,
      'oops',
      performance({ id: 2, pieceTitle: '' }),
      performance({ id: 3, credits: 'nope' }),
      performance({ id: 4, videoId: 'short' }),
      performance({ id: 5 }),
    ]);
    const items = await ComparisonAPI.getSectorPerformances(100);
    assert.deepEqual(
      items?.map((item) => item.id),
      [1, 5]
    );
  });

  test('모르는 칸은 무시한다', async () => {
    respond([
      performance({
        mediaUrl: 'https://media.example/full.m4a',
        highlight: { startMs: 60_000, endMs: 180_000 },
        sourceKind: 'movement',
      }),
    ]);
    const items = await ComparisonAPI.getSectorPerformances(100);
    assert.equal(items?.length, 1);
    assert.equal(Object.hasOwn(items?.[0] ?? {}, 'mediaUrl'), false);
  });

  test('모르는 역할의 크레딧은 그 줄만 빼고, 주 연주자였거나 남는 크레딧이 없으면 연주를 버린다', async () => {
    const conductor = {
      artistId: 6,
      artistName: '지휘자',
      role: 'conductor',
      isPrimary: false,
      displayOrder: 1,
    };
    const unknownRole = { ...conductor, artistId: 9, role: 'narrator' };
    respond([
      performance({ id: 1, credits: [unknownRole, ...(performance().credits as unknown[])] }),
      performance({ id: 2, credits: [unknownRole] }),
      performance({ id: 3, credits: [conductor] }),
      // 주 연주자 줄의 역할을 모르면 지휘자를 주 연주자로 올리지 않고 연주를 버린다
      performance({ id: 4, credits: [{ ...unknownRole, isPrimary: true }, conductor] }),
    ]);
    const items = await ComparisonAPI.getSectorPerformances(100);
    assert.deepEqual(
      items?.map((item) => [item.id, item.credits.map((credit) => credit.artistId)]),
      [
        [1, [5]],
        [3, [6]],
      ]
    );
  });
});

describe('연주자 비교 연주(쪽 단위)', () => {
  test('깨진 항목을 버려도 다음 쪽 커서는 그대로다', async () => {
    respond({ items: [performance({ id: 1 }), { id: 'x' }], nextCursor: 'next-1' });
    const page = await ComparisonAPI.getByArtist(5);
    assert.deepEqual(
      page.items.map((item) => item.id),
      [1]
    );
    assert.equal(page.nextCursor, 'next-1');
  });
});

describe('비교 작품·구간·장르', () => {
  const piece = (pieceId: number, overrides: Record<string, unknown> = {}) => ({
    pieceId,
    pieceTitle: `곡 ${pieceId}`,
    composerId: 7,
    composerName: '쇼팽',
    sectorCount: 2,
    performerCount: 3,
    performers: [{ artistId: 5, artistName: '조성진' }, { artistId: 'bad' }],
    ...overrides,
  });

  test('작품 쪽: 틀린 작품을 버려도 받은 수는 서버가 보낸 수다', async () => {
    respond([piece(1), piece(2, { sectorCount: 'many' }), piece(3)]);
    const page = await ComparisonAPI.getPiecePage({ limit: 3 });
    assert.deepEqual(
      page.items.map((item) => item.pieceId),
      [1, 3]
    );
    assert.equal(page.received, 3);
    // 얼굴 줄은 틀린 사람만 뺀다
    assert.deepEqual(
      page.items[0].performers.map((performer) => performer.artistId),
      [5]
    );
  });

  test('구간: 틀린 구간만 버린다', async () => {
    const sector = (id: number, overrides: Record<string, unknown> = {}) => ({
      id,
      pieceId: 1000,
      sectorName: `구간 ${id}`,
      readyPerformanceCount: 4,
      primaryArtistCount: 4,
      ...overrides,
    });
    respond([sector(1), sector(2, { readyPerformanceCount: null }), sector(3)]);
    const sectors = await ComparisonAPI.getPieceSectors(1000);
    assert.deepEqual(
      sectors?.map((item) => item.id),
      [1, 3]
    );
  });

  test('장르: 모르는 장르와 틀린 항목만 버린다', async () => {
    respond([
      { genre: 'symphony', pieceCount: 3, portraits: [{ composerId: 7, avatarUrl: 'a.jpg' }] },
      { genre: 'opera-ballet', pieceCount: 1, portraits: [] },
      { genre: 'piano', pieceCount: 'x', portraits: [] },
      { genre: 'concerto', pieceCount: 2, portraits: [{ composerId: -1, avatarUrl: 'b.jpg' }] },
    ]);
    const genres = await ComparisonAPI.getGenreSummaries();
    assert.deepEqual(
      genres.map((item) => [item.genre, item.portraits.length]),
      [
        ['symphony', 1],
        ['concerto', 0],
      ]
    );
  });
});
