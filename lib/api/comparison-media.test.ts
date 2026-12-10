/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { pairFileMomentsFor, parseMedia, parseMediaPartInfo } from '@/lib/api/comparison-media';

function part(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    partId: 4321,
    ordinal: 4,
    number: 'IV',
    label: 'Allegro',
    labelEn: null,
    startMs: 1_336_000,
    endMs: 1_886_000,
    attaccaIn: true,
    confidence: 'medium',
    ...overrides,
  };
}

function media(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    profile: 'v2-fs720',
    files: [
      {
        url: 'https://kang1027.com/classicmap/clips/media/NWWbA5H5pEs.3fa9c1d2e4b5.v2-fs720.mp4',
        sourceStartMs: 0,
        sourceEndMs: 1_899_000,
        sizeBytes: 276_824_064,
      },
    ],
    highlight: { startMs: 1_367_000, endMs: 1_431_000 },
    work: { startMs: 4_000, endMs: 1_886_000 },
    part: part(),
    parts: [
      part({ partId: 4318, ordinal: 1, number: 'I', startMs: 4_000, endMs: 470_000 }),
      part(),
    ],
    ...overrides,
  };
}

describe('parseMedia', () => {
  test('맞는 모양을 그대로 읽는다', () => {
    const parsed = parseMedia(media());
    assert.ok(parsed);
    assert.equal(parsed.profile, 'v2-fs720');
    assert.equal(parsed.files[0].sizeBytes, 276_824_064);
    assert.deepEqual(parsed.work, { startMs: 4_000, endMs: 1_886_000 });
    assert.equal(parsed.part?.ordinal, 4);
    assert.equal(parsed.part?.number, 'IV');
    assert.equal(parsed.part?.confidence, 'medium');
    assert.deepEqual(
      parsed.parts.map((item) => item.partId),
      [4318, 4321]
    );
  });

  test('없으면 null', () => {
    assert.equal(parseMedia(null), null);
    assert.equal(parseMedia(undefined), null);
    assert.equal(parseMedia('media'), null);
  });

  test('재생에 쓰는 칸이 틀리면 통째로 null', () => {
    const broken: Record<string, unknown>[] = [
      { profile: '' },
      { files: [] },
      { files: 'x' },
      { files: [{ url: 'ftp://x', sourceStartMs: 0, sourceEndMs: 2_000_000 }] },
      // https 만 받는다
      { files: [{ url: 'http://x/a.mp4', sourceStartMs: 0, sourceEndMs: 2_000_000 }] },
      { files: [{ url: 'https://x/a.mp4', sourceStartMs: 10, sourceEndMs: 5 }] },
      { highlight: { startMs: 5, endMs: 5 } },
      { work: null },
      // 띠가 작품 범위 밖
      { highlight: { startMs: 0, endMs: 60_000 } },
      // 파일이 작품 끝을 덮지 못함
      { files: [{ url: 'https://x/a.mp4', sourceStartMs: 0, sourceEndMs: 1_000_000 }] },
      // 파일 사이에 빈틈
      {
        files: [
          { url: 'https://x/a.mp4', sourceStartMs: 0, sourceEndMs: 900_000 },
          { url: 'https://x/b.mp4', sourceStartMs: 950_000, sourceEndMs: 1_899_000 },
        ],
      },
    ];
    for (const overrides of broken) {
      assert.equal(parseMedia(media(overrides)), null, JSON.stringify(overrides));
    }
  });

  test('음량 곡선은 읽고, 없거나 틀리면 곡선만 null', () => {
    const loudness = { stepMs: 1_000, startMs: 2_500, curveRelDb: [-12.5, -3, 0] };
    assert.deepEqual(parseMedia(media({ loudness }))?.loudness, loudness);
    assert.equal(parseMedia(media())?.loudness, null);
    const broken: unknown[] = [
      null,
      'x',
      { ...loudness, stepMs: 0 },
      { ...loudness, startMs: -1 },
      { ...loudness, startMs: '2500' },
      { ...loudness, curveRelDb: [0] },
      { ...loudness, curveRelDb: [0, null] },
      { ...loudness, curveRelDb: 'x' },
    ];
    for (const value of broken) {
      const parsed = parseMedia(media({ loudness: value }));
      assert.ok(parsed, JSON.stringify(value));
      assert.equal(parsed.loudness, null, JSON.stringify(value));
    }
  });

  test('여러 파일이 이어 덮으면 읽는다', () => {
    const parsed = parseMedia(
      media({
        files: [
          { url: 'https://x/a.mp4', sourceStartMs: 0, sourceEndMs: 1_000_000 },
          { url: 'https://x/b.mp4', sourceStartMs: 990_000, sourceEndMs: 1_899_000 },
        ],
      })
    );
    assert.equal(parsed?.files.length, 2);
    assert.equal(parsed?.files[1].sizeBytes, null);
  });

  test('악장은 틀려도 재생 정보는 남긴다', () => {
    const parsed = parseMedia(
      media({ part: { partId: 'x' }, parts: [part(), part({ startMs: 1 })] })
    );
    assert.ok(parsed);
    assert.equal(parsed.part, null);
    // 시작 순이 아니거나 하나라도 틀리면 목록을 비운다
    assert.deepEqual(parsed.parts, []);
  });

  test('모르는 확신도는 null, 모르는 칸은 무시한다', () => {
    const parsed = parseMedia(
      media({ part: part({ confidence: 'certain' }), fullAlignment: true, extra: { x: 1 } })
    );
    assert.equal(parsed?.part?.confidence, null);
    assert.equal(Object.hasOwn(parsed ?? {}, 'fullAlignment'), false);
  });
});

describe('parseMediaPartInfo', () => {
  test('구간 악장', () => {
    assert.deepEqual(
      parseMediaPartInfo({ partId: 7, ordinal: 2, number: null, label: 'Adagio', labelEn: '' }),
      { partId: 7, ordinal: 2, number: null, label: 'Adagio', labelEn: null }
    );
    // 비교 구간: 조·박자를 찾을 하위 악장. 없거나 틀린 값이면 칸을 두지 않는다(옛 서버와 같게)
    assert.deepEqual(
      parseMediaPartInfo({
        partId: 40091,
        ordinal: 3,
        number: 'III',
        label: null,
        labelEn: null,
        notationPartId: 40097,
      }),
      {
        partId: 40091,
        ordinal: 3,
        number: 'III',
        label: null,
        labelEn: null,
        notationPartId: 40097,
      }
    );
    assert.equal(
      'notationPartId' in (parseMediaPartInfo({ partId: 7, notationPartId: null }) ?? {}),
      false
    );
    assert.equal(parseMediaPartInfo(null), null);
    assert.equal(parseMediaPartInfo({ partId: 0 }), null);
  });
});

describe('pairFileMomentsFor', () => {
  const pair = {
    fileMoments: [
      { performanceId: 1, atMs: 10_000, label: '절정' },
      { performanceId: 1, atMs: 90_000, label: '가장 여린 곳' },
      { performanceId: 2, atMs: 10_000, label: '절정' },
    ],
  };

  test('media 가 없으면 그 연주의 띠 안 것만', () => {
    assert.deepEqual(
      pairFileMomentsFor(pair, { id: 1, startMs: 0, endMs: 60_000, media: null }).map(
        (moment) => moment.atMs
      ),
      [10_000]
    );
  });

  test('media 가 있으면 작품 범위까지', () => {
    const parsed = parseMedia(media());
    assert.ok(parsed);
    assert.deepEqual(
      pairFileMomentsFor(pair, { id: 1, startMs: 1_367_000, endMs: 1_431_000, media: parsed }).map(
        (moment) => moment.atMs
      ),
      [10_000, 90_000]
    );
  });
});
