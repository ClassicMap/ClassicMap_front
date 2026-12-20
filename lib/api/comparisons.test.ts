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

describe('주 연주자 크레딧', () => {
  const soloist = {
    artistId: 5,
    artistName: '조성진',
    role: 'soloist',
    isPrimary: true,
    displayOrder: 0,
  };
  const conductor = {
    artistId: 6,
    artistName: '지휘자',
    role: 'conductor',
    isPrimary: false,
    displayOrder: 1,
  };

  test('주 연주자 줄이 깨졌거나 주 연주자인지 모르는 줄을 못 읽으면 연주를 버린다', async () => {
    respond([
      // 주 연주자 artistId 가 틀림
      performance({ id: 1, credits: [{ ...soloist, artistId: 'x' }, conductor] }),
      // 주 연주자 이름이 빔
      performance({ id: 2, credits: [{ ...soloist, artistName: '' }, conductor] }),
      // isPrimary 가 없는 줄을 못 읽음(주 연주자였을 수 있다)
      performance({
        id: 3,
        credits: [{ ...soloist, isPrimary: undefined, artistId: 0 }, conductor],
      }),
      // 객체가 아닌 줄
      performance({ id: 4, credits: [null, soloist] }),
      // 주 연주자가 아닌 줄이 깨진 것은 그 줄만 뺀다
      performance({ id: 5, credits: [soloist, { ...conductor, artistId: 'x' }] }),
    ]);
    const items = await ComparisonAPI.getSectorPerformances(100);
    assert.deepEqual(
      items?.map((item) => [item.id, item.credits.map((credit) => credit.artistId)]),
      [[5, [5]]]
    );
  });
});

describe('하나도 못 읽은 목록', () => {
  test('항목이 있었는데 하나도 못 읽으면 오류로 간다(빈 목록으로 성공하지 않는다)', async () => {
    respond([performance({ id: 1, clipStatus: 'new' }), performance({ id: 2, pieceTitle: null })]);
    await assert.rejects(ComparisonAPI.getSectorPerformances(100));
    respond([{ piece_id: 1 }, { piece_id: 2 }]);
    await assert.rejects(ComparisonAPI.getPiecePage({ limit: 2 }));
  });

  test('빈 목록은 그대로 빈 목록이다', async () => {
    respond([]);
    assert.deepEqual(await ComparisonAPI.getSectorPerformances(100), []);
  });

  test('일부러 거른 것뿐이면(모르는 장르) 빈 목록으로 성공한다', async () => {
    respond([{ genre: 'opera-ballet', pieceCount: 1, portraits: [] }]);
    assert.deepEqual(await ComparisonAPI.getGenreSummaries(), []);
  });

  test('곁들이는 얼굴 줄은 다 틀려도 작품은 남는다', async () => {
    respond([
      {
        pieceId: 1,
        pieceTitle: '곡',
        composerId: 7,
        composerName: '쇼팽',
        sectorCount: 1,
        performerCount: 1,
        performers: [{ artistId: 'x' }],
      },
    ]);
    const page = await ComparisonAPI.getPiecePage({ limit: 1 });
    assert.deepEqual(
      page.items.map((item) => [item.pieceId, item.performers.length]),
      [[1, 0]]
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

describe('연주자 비교 요약', () => {
  const summary = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: 1,
    sectorId: 100,
    pieceId: 1000,
    pieceTitle: '피아노 협주곡 1번',
    pieceTitleEn: 'Piano Concerto No. 1',
    composerId: 7,
    composerName: '쇼팽',
    composerNameEn: 'Chopin',
    sectorName: '1악장',
    sectorNameEn: null,
    startMs: 1_000,
    endMs: 150_000,
    videoId: 'abcdefghijk',
    ...overrides,
  });

  test('요약 주소로 묻고 두 언어 이름을 함께 담는다', async () => {
    let asked = '';
    globalThis.fetch = async (input) => {
      asked = String(input);
      return new Response(JSON.stringify({ items: [summary()], nextCursor: null }), {
        headers: { 'content-type': 'application/json' },
      });
    };
    const page = await ComparisonAPI.getArtistSummary(5);
    assert.match(asked, /\/artists\/5\/comparison-summary\?limit=100$/);
    assert.equal(page.nextCursor, null);
    const [item] = page.items;
    assert.equal(item.endMs, 150_000);
    assert.equal(item.videoId, 'abcdefghijk');
    assert.deepEqual(item.names?.composerName, { ko: '쇼팽', en: 'Chopin' });
    assert.deepEqual(item.names?.sectorName, { ko: '1악장', en: null });
  });

  test('모양이 틀린 줄만 빼고 다음 쪽 커서는 그대로 둔다', async () => {
    respond({
      items: [
        summary({ id: 1 }),
        summary({ id: 2, endMs: 0 }),
        summary({ id: 3, videoId: 'short' }),
        { id: 'x' },
        summary({ id: 4, videoId: null }),
      ],
      nextCursor: '4',
    });
    const page = await ComparisonAPI.getArtistSummary(5, { cursor: '9', limit: 3 });
    assert.deepEqual(
      page.items.map((item) => [item.id, item.videoId ?? null]),
      [
        [1, 'abcdefghijk'],
        [4, null],
      ]
    );
    assert.equal(page.nextCursor, '4');
  });

  test('없는 연주자는 빈 목록이다', async () => {
    globalThis.fetch = async () => new Response(null, { status: 404 });
    const page = await ComparisonAPI.getArtistSummary(5);
    assert.deepEqual(page, { items: [], nextCursor: null });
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

describe('원본 파일 재생 칸', () => {
  test('media 가 틀려도 연주는 살리고 media 만 null 로 둔다', async () => {
    respond([
      performance({ id: 1, media: { profile: 'v2-fs720', files: 'broken' } }),
      performance({ id: 2, media: null }),
      performance({ id: 3 }),
    ]);
    const items = await ComparisonAPI.getSectorPerformances(100);
    assert.deepEqual(
      items?.map((item) => [item.id, item.media]),
      [
        [1, null],
        [2, null],
        [3, null],
      ]
    );
  });

  test('노트·추천 비교의 fileMoments 와 구간 part 를 읽는다', async () => {
    const note = {
      headline: '제목',
      body: '본문',
      moments: [{ offsetMs: 1000, label: '절정' }],
      fileMoments: [
        { atMs: 150_000, label: '절정' },
        { atMs: 200_000, label: '가장 여린 곳' },
        { atMs: -1, label: '틀림' },
        { atMs: 5, label: '' },
      ],
      facts: [],
    };
    const media = {
      profile: 'v2-fs720',
      files: [{ url: 'https://x/a.mp4', sourceStartMs: 0, sourceEndMs: 300_000 }],
      highlight: { startMs: 0, endMs: 150_000 },
      work: { startMs: 0, endMs: 250_000 },
      part: null,
      parts: [],
    };
    respond([performance({ id: 1, note }), performance({ id: 2, note, media })]);
    const [clipOnly, withMedia] = (await ComparisonAPI.getSectorPerformances(100)) ?? [];
    // media 가 없으면 띠(0~150초, 끝 포함) 밖은 버리고, 있으면 작품 범위까지 남긴다
    assert.deepEqual(clipOnly.note?.fileMoments, [{ atMs: 150_000, label: 'moment::절정' }]);
    assert.deepEqual(
      withMedia.note?.fileMoments.map((moment) => moment.atMs),
      [150_000, 200_000]
    );

    respond([
      {
        id: 40,
        pieceId: 75,
        sectorName: '4악장',
        readyPerformanceCount: 3,
        primaryArtistCount: 3,
        part: { partId: 4321, ordinal: 4, number: 'IV', label: 'Allegro', labelEn: null },
        featuredPair: {
          performanceIds: [1, 2],
          title: '추천',
          note: '설명',
          moments: [],
          fileMoments: [
            { performanceId: 1, atMs: 10, label: '절정' },
            { performanceId: 9, atMs: 10, label: '절정' },
          ],
        },
      },
      { id: 41, pieceId: 75, sectorName: '1악장', readyPerformanceCount: 3, primaryArtistCount: 3 },
    ]);
    const sectors = (await ComparisonAPI.getPieceSectors(75)) ?? [];
    assert.equal(sectors[0].part?.ordinal, 4);
    assert.deepEqual(sectors[0].featuredPair?.fileMoments, [
      { performanceId: 1, atMs: 10, label: 'moment::절정' },
    ]);
    assert.equal(sectors[1].part, null);
  });
});
