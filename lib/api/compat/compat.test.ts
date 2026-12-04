/// <reference types="node" />
/**
 * 서버가 새 칸(media·fileMoments·구간 part)을 내보내도 이미 깔린 앱이 비교 목록을 그대로 읽는지 본다.
 * 1.4.1(스토어 출시)·main(1.4.2 다시 빌드 기준) 파서 사본과 지금 파서를, 운영 스냅샷과 새 칸을 채운 가짜 스냅샷에
 * 돌려 어느 항목도 버리지 않는지 확인한다. 스냅샷은 scripts/test/snapshot-comparisons.mjs 로 다시 받는다
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, describe, test } from 'node:test';

import { API_BASE_URL } from '@/lib/api/client';
import { ComparisonAPI as currentAPI } from '@/lib/api/comparisons';
import { ComparisonAPI as api141 } from '@/lib/api/compat/comparisons-1.4.1';
import { ComparisonAPI as apiMain } from '@/lib/api/compat/comparisons-main';

type Json = Record<string, unknown>;
type Responses = Record<string, unknown>;

/** 파서마다 같은 이름으로 부르는 것만 */
interface ParserAPI {
  getGenreSummaries: () => Promise<unknown[]>;
  getPieces: (options: { offset: number; limit: number }) => Promise<unknown[]>;
  getPieceSectors: (pieceId: number) => Promise<unknown[] | null>;
  getSectorPerformances: (sectorId: number) => Promise<unknown[] | null>;
  getByArtist: (
    artistId: number,
    options: { limit: number }
  ) => Promise<{ items: unknown[]; nextCursor: string | null }>;
}

const PARSERS: [string, ParserAPI][] = [
  ['1.4.1', api141 as unknown as ParserAPI],
  ['main', apiMain as unknown as ParserAPI],
  ['지금', currentAPI as unknown as ParserAPI],
];

const production = JSON.parse(
  readFileSync(new URL('./fixtures/production.json', import.meta.url), 'utf8')
) as { takenAt: string; responses: Responses };

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** 스냅샷의 응답을 돌려준다. 없는 경로는 404 */
function serve(responses: Responses) {
  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    const key = url.startsWith(API_BASE_URL) ? url.slice(API_BASE_URL.length) : url;
    if (!(key in responses)) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify(responses[key]), {
      headers: { 'content-type': 'application/json' },
    });
  };
}

function records(value: unknown): Json[] {
  return Array.isArray(value)
    ? value.filter((item): item is Json => typeof item === 'object' && item !== null)
    : [];
}

/** 운영 스냅샷에 B2 모양(back src/comparison/model.rs)의 새 칸을 채운 사본 */
function withMediaFields(responses: Responses): Responses {
  const copy = structuredClone(responses) as Responses;
  let partId = 9000;
  const fillPerformance = (performance: Json) => {
    const startMs = Number(performance.startMs);
    const endMs = Number(performance.endMs);
    const work = { startMs: Math.max(0, startMs - 90_000), endMs: endMs + 90_000 };
    partId += 1;
    const part = {
      partId,
      ordinal: 4,
      number: 'IV',
      label: 'Allegro',
      labelEn: null,
      startMs: work.startMs,
      endMs: work.endMs,
      attaccaIn: false,
      confidence: 'high',
    };
    performance.media = {
      profile: 'v2-fs720',
      files: [
        {
          url: `https://kang1027.com/classicmap/clips/media/${String(performance.videoId)}.000000000000.v2-fs720.mp4`,
          sourceStartMs: 0,
          sourceEndMs: work.endMs + 5_000,
          sizeBytes: 123_456_789,
        },
      ],
      highlight: { startMs, endMs },
      work,
      part,
      parts: [part],
      // 아직 없는 칸(4단계)도 섞어 모르는 칸을 무시하는지 본다
      fullAlignment: true,
    };
    const note = performance.note as Json | null;
    if (note) {
      note.fileMoments = [
        { atMs: startMs + 1_000, label: '절정' },
        // 띠 밖(작품 범위 안)
        { atMs: work.startMs + 500, label: '가장 여린 곳' },
      ];
    }
  };
  for (const [key, value] of Object.entries(copy)) {
    if (/\/comparison-performances/.test(key)) {
      const items = Array.isArray(value) ? value : (value as Json).items;
      records(items).forEach(fillPerformance);
    }
    if (/\/comparison-sectors$/.test(key)) {
      for (const sector of records(value)) {
        sector.part = { partId: 77, ordinal: 4, number: 'IV', label: 'Allegro', labelEn: null };
        const pair = sector.featuredPair as Json | null;
        if (pair && Array.isArray(pair.performanceIds)) {
          pair.fileMoments = [
            { performanceId: pair.performanceIds[0], atMs: 12_000, label: '절정' },
          ];
        }
      }
    }
  }
  return copy;
}

const SNAPSHOTS: [string, Responses][] = [
  ['운영 스냅샷', production.responses],
  ['새 칸을 채운 가짜 스냅샷', withMediaFields(production.responses)],
];

const pieceIds = Object.keys(production.responses).flatMap((key) => {
  const match = /^\/pieces\/(\d+)\/comparison-sectors$/.exec(key);
  return match ? [Number(match[1])] : [];
});

describe('이미 깔린 앱이 새 응답을 읽는다', () => {
  for (const [snapshotName, responses] of SNAPSHOTS) {
    for (const [parserName, parser] of PARSERS) {
      test(`${parserName} 파서 · ${snapshotName}: 버리는 항목 없이 다 읽는다`, async () => {
        serve(responses);
        const raw = (key: string) => responses[key];

        const genres = await parser.getGenreSummaries();
        assert.equal(genres.length, records(raw('/comparison-genres')).length, '장르');

        const pieces = await parser.getPieces({ offset: 0, limit: 24 });
        assert.equal(
          pieces.length,
          records(raw('/comparison-pieces?offset=0&limit=24')).length,
          '작품'
        );

        assert.ok(pieceIds.length > 0);
        for (const pieceId of pieceIds) {
          const sectorsKey = `/pieces/${pieceId}/comparison-sectors`;
          const sectors = await parser.getPieceSectors(pieceId);
          assert.equal(sectors?.length, records(raw(sectorsKey)).length, sectorsKey);
          for (const sector of records(raw(sectorsKey))) {
            const key = `/sectors/${String(sector.id)}/comparison-performances`;
            const performances = await parser.getSectorPerformances(Number(sector.id));
            assert.equal(performances?.length, records(raw(key)).length, key);
          }
        }

        const artistKey = Object.keys(responses).find((key) => key.startsWith('/artists/'));
        assert.ok(artistKey);
        const artistId = Number(/^\/artists\/(\d+)\//.exec(artistKey)?.[1]);
        const page = await parser.getByArtist(artistId, { limit: 10 });
        assert.equal(page.items.length, records((raw(artistKey) as Json).items).length, '연주자');
      });
    }
  }
});

describe('지금 파서가 새 칸을 읽는다', () => {
  test('운영 스냅샷: 서버가 보낸 media 의 있고 없음을 그대로 따른다', async (t) => {
    const sentAny = Object.entries(production.responses).some(
      ([key, value]) =>
        /\/comparison-performances/.test(key) &&
        records(Array.isArray(value) ? value : (value as Json).items).some(
          (item) => item.media != null
        )
    );
    if (!sentAny) {
      // 다 null 이면 null 끼리 견주는 빈 확인이라 건너뛴 것으로 드러낸다. 운영에 media 가 생기면 스냅샷을 다시 받는다
      t.skip(
        '운영 스냅샷에 media 가 있는 연주가 없음(scripts/test/snapshot-comparisons.mjs 로 다시 받을 것)'
      );
      return;
    }
    serve(production.responses);
    for (const pieceId of pieceIds) {
      for (const sector of records(production.responses[`/pieces/${pieceId}/comparison-sectors`])) {
        const key = `/sectors/${String(sector.id)}/comparison-performances`;
        const performances = (await currentAPI.getSectorPerformances(Number(sector.id))) ?? [];
        const sent = records(production.responses[key]).map((item) => item.media != null);
        assert.deepEqual(
          performances.map((item) => item.media !== null),
          sent,
          key
        );
      }
    }
  });

  test('가짜 스냅샷: 모든 연주에 media, 노트에 fileMoments, 구간에 part', async () => {
    const fake = withMediaFields(production.responses);
    serve(fake);
    let notes = 0;
    for (const pieceId of pieceIds) {
      const sectors = (await currentAPI.getPieceSectors(pieceId)) ?? [];
      for (const sector of sectors) {
        assert.equal(sector.part?.ordinal, 4);
        if (sector.featuredPair) assert.equal(sector.featuredPair.fileMoments.length, 1);
        const performances = (await currentAPI.getSectorPerformances(sector.id)) ?? [];
        for (const performance of performances) {
          assert.ok(performance.media, `연주 ${performance.id}`);
          assert.equal(performance.media.highlight.startMs, performance.startMs);
          assert.equal(performance.media.part?.number, 'IV');
          if (performance.note) {
            notes += 1;
            assert.equal(performance.note.fileMoments.length, 2);
          }
        }
      }
    }
    assert.ok(notes > 0, '노트가 있는 연주가 스냅샷에 있어야 fileMoments 를 본다');
  });
});
