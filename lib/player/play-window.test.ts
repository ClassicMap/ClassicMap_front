/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  BAND_TAIL_SEC,
  bandOffset,
  clipFadeSecFor,
  crossedEnd,
  extendedWindow,
  fadeSpan,
  fileCovering,
  type PlaySource,
  type MomentSide,
  parseTrackMedia,
  sameSourceMoment,
  spanGain,
  startFor,
  windowFor,
} from '@/lib/player/play-window';
import { WORK_PART_ID } from '@/lib/player/media-alignment';
import type { MediaAlignmentSet, MediaPart } from '@/types/models';

const band = { fromSec: 1_367, toSec: 1_431 };
const work = { fromSec: 4, toSec: 1_886 };

describe('창 정하기', () => {
  test('대기열·목록 「하이라이트만」은 띠 끝 + 여운, 「전곡」·비교 화면은 작품 끝', () => {
    assert.deepEqual(windowFor('list', 'highlight', band, work), {
      fromSec: 1_367,
      toSec: 1_431 + BAND_TAIL_SEC,
      kind: 'band',
    });
    assert.deepEqual(windowFor('list', 'full', band, work), { ...work, kind: 'work' });
    assert.deepEqual(windowFor('slot', 'highlight', band, work), { ...work, kind: 'work' });
  });

  test('여운은 작품 끝을 넘지 않는다', () => {
    assert.equal(windowFor('list', 'highlight', band, { fromSec: 4, toSec: 1_432 }).toSec, 1_432);
  });

  test('띠 창을 늘리면 작품 끝까지', () => {
    const window = windowFor('list', 'highlight', band, work);
    assert.deepEqual(extendedWindow(window, work), { fromSec: 1_367, toSec: 1_886, kind: 'work' });
  });
});

describe('시작 위치 가드', () => {
  const slot = windowFor('slot', 'highlight', band, work);
  test('비교 화면: 저장 위치가 작품 창 안이면 거기, 아니면 띠 시작', () => {
    assert.equal(startFor('slot', slot, band, 1_500), 1_500);
    assert.equal(startFor('slot', slot, band, 100), 100);
    assert.equal(startFor('slot', slot, band, undefined), 1_367);
    // 작품 끝 3초 안·작품 밖
    assert.equal(startFor('slot', slot, band, 1_884), 1_367);
    assert.equal(startFor('slot', slot, band, 2), 1_367);
  });

  test('띠 창은 띠 시작, 작품 창(「전곡」)은 작품 시작', () => {
    assert.equal(startFor('list', windowFor('list', 'highlight', band, work), band, 1_500), 1_367);
    assert.equal(startFor('list', windowFor('list', 'full', band, work), band, 1_500), 4);
  });
});

describe('창 끝 판정', () => {
  test('자연 재생으로 넘을 때만', () => {
    assert.equal(crossedEnd(1_432.3, 1_432.55, 1_432.5), true);
    assert.equal(crossedEnd(1_432.3, 1_432.5, 1_432.5), true);
    // 이미 지남(이어 듣기 위치가 띠 끝 뒤)
    assert.equal(crossedEnd(1_440, 1_440.25, 1_432.5), false);
    // 2초 넘게 뜀(끝 너머로 옮김)
    assert.equal(crossedEnd(1_400, 1_450, 1_432.5), false);
    // 뒤로 옮김
    assert.equal(crossedEnd(1_440, 1_430, 1_432.5), false);
    // 아직 전
    assert.equal(crossedEnd(1_430, 1_430.25, 1_432.5), false);
  });
});

describe('줄이는 구간', () => {
  const file = (window: PlaySource['window']): PlaySource => ({
    kind: 'file',
    url: 'https://x/a.mp4',
    offsetSec: 0,
    band,
    window,
    path: 'list',
  });

  test('원본 파일 띠 창: 띠 끝부터 여운 끝까지(맺는 화음은 그대로)', () => {
    assert.deepEqual(fadeSpan(file(windowFor('list', 'highlight', band, work)), 1_899), {
      fromSec: 1_431,
      toSec: 1_432.5,
    });
  });

  test('작품 창: 작품 끝 2초', () => {
    assert.deepEqual(fadeSpan(file(windowFor('slot', 'highlight', band, work)), 1_899), {
      fromSec: 1_884,
      toSec: 1_886,
    });
  });

  test('띠 끝이 작품 끝이라 여운이 없으면 작품 끝 2초', () => {
    const tight = windowFor('list', 'highlight', band, { fromSec: 4, toSec: 1_431 });
    assert.deepEqual(fadeSpan(file(tight), 1_899), { fromSec: 1_429, toSec: 1_431 });
  });

  test('클립: 클립 끝 2초(운영 값), 8초보다 짧으면 없음', () => {
    const clip: PlaySource = {
      kind: 'clip',
      url: 'https://x/clip.mp4',
      offsetSec: 1_367,
      band,
      window: { ...band, kind: 'band' },
      path: 'slot',
    };
    assert.deepEqual(fadeSpan(clip, 64), { fromSec: 1_429, toSec: 1_431 });
    assert.equal(fadeSpan(clip, 6), null);
    // fullMedia 스위치를 켠 동안은 0.8초
    const short = fadeSpan(clip, 64, clipFadeSecFor(true));
    assert.ok(short);
    assert.equal(short.toSec, 1_431);
    assert.ok(Math.abs(short.fromSec - 1_430.2) < 1e-9);
    assert.equal(fadeSpan(clip, 64, 0), null);
  });

  test('클립 끝 페이드 길이: 스위치를 끄면 2초, 켜면 0.8초, ?clipFade= 가 있으면 그 값', () => {
    assert.equal(clipFadeSecFor(false), 2);
    assert.equal(clipFadeSecFor(true), 0.8);
    assert.equal(clipFadeSecFor(false, 1.2), 1.2);
    assert.equal(clipFadeSecFor(true, 2), 2);
    assert.equal(clipFadeSecFor(false, 0), 0);
  });

  test('띠 끝 여운 페이드 이득: 띠 끝 1, 0.75초 뒤 1/4, 여운 끝 0', () => {
    const span = fadeSpan(file(windowFor('list', 'highlight', band, work)), 1_899);
    assert.equal(spanGain(1_430.9, span), 1);
    assert.equal(spanGain(1_431, span), 1);
    assert.equal(spanGain(1_431.75, span), 0.25);
    assert.equal(spanGain(1_432.5, span), 0);
  });
});

describe('파일·세션', () => {
  const media = {
    files: [{ url: 'https://x/a.mp4', sourceStartMs: 0, sourceEndMs: 1_899_000 }],
    band: { startMs: 1_367_000, endMs: 1_431_000 },
    work: { startMs: 4_000, endMs: 1_886_000 },
    part: null,
    parts: [],
  };

  test('창 전체를 덮는 파일 하나만', () => {
    assert.equal(fileCovering(media, work)?.url, 'https://x/a.mp4');
    assert.equal(fileCovering(media, { fromSec: 4, toSec: 1_950 }), null);
  });

  test('세션에 저장한 media 를 다시 읽는다. 틀리면 null', () => {
    assert.deepEqual(parseTrackMedia(JSON.parse(JSON.stringify(media))), media);
    assert.equal(parseTrackMedia({ ...media, files: [{ url: 1 }] }), null);
    assert.equal(parseTrackMedia({ ...media, work: null }), null);
    assert.equal(parseTrackMedia(null), null);
  });

  test('띠 안 위치', () => {
    assert.equal(bandOffset(1_377, band), 10);
    assert.equal(bandOffset(1_300, band), null);
    assert.equal(bandOffset(1_440, band), null);
  });
});

describe('같은 지점', () => {
  const part = (partId: number, ordinal: number, fromSec: number, toSec: number): MediaPart => ({
    partId,
    ordinal,
    number: String(ordinal),
    label: null,
    labelEn: null,
    startMs: fromSec * 1000,
    endMs: toSec * 1000,
    attaccaIn: false,
    confidence: 'high',
  });
  // A: 띠 100~160(클립 60초), 작품 0~1000, 악장 0~400·400~1000
  const a: MomentSide = {
    id: 1,
    band: { fromSec: 100, toSec: 160 },
    clipLengthSec: 60,
    alignment: null,
    work: { fromSec: 0, toSec: 1_000 },
    parts: [part(11, 1, 0, 400), part(12, 2, 400, 1_000)],
  };
  // B: 띠 220~250(클립 30초), 작품 20~820, 악장 20~320·320~820
  const b: MomentSide = {
    id: 2,
    band: { fromSec: 220, toSec: 250 },
    clipLengthSec: 30,
    alignment: null,
    work: { fromSec: 20, toSec: 820 },
    parts: [part(11, 1, 20, 320), part(12, 2, 320, 820)],
  };

  test('3번: 띠 안이면 클립 지도(없으면 띠 안 비율) + 상대 띠 시작', () => {
    // 띠 안 절반 → B 띠 안 절반
    assert.equal(sameSourceMoment(130, a, b), 235);
  });

  test('3번: 클립 지도가 있으면 지도 값에 띠 시작을 더한다', () => {
    const withMap = (side: MomentSide, positionsMs: number[]): MomentSide => ({
      ...side,
      alignment: { referencePerformanceId: 1, stepMs: 10_000, positionsMs },
    });
    // A 기준 0·10·20·…·60초 ↔ B 0·2·4·…(B 는 앞 20초가 빠르게 지나감)
    const mapped = sameSourceMoment(
      110,
      withMap(a, [0, 10_000, 20_000, 30_000, 40_000, 50_000, 60_000]),
      withMap(b, [0, 2_000, 4_000, 6_000, 18_000, 24_000, 30_000])
    );
    assert.equal(mapped, 222);
  });

  test('4번: 띠 밖이면 같은 악장 안 비율', () => {
    // A 2악장(400~1000) 절반 = 700 → B 2악장(320~820) 절반 = 570
    assert.equal(sameSourceMoment(700, a, b), 570);
  });

  test('4번: 악장이 없으면 작품 안 비율', () => {
    assert.equal(sameSourceMoment(500, { ...a, parts: [] }, b), 420);
  });

  test('1·2번: 같은 악장이 전곡 정렬 지도에 있으면 띠 안이어도 지도가 먼저, 반복은 첫째 판(C1)', () => {
    // A(원본 7)가 기준. B(원본 8) 2악장은 A 의 400~460 을 두 번(반복) 듣는 동안 한 번만 지나간다
    const alignments: MediaAlignmentSet = {
      pieceId: 1,
      stepMs: 10_000,
      parts: [
        {
          partId: 12,
          referenceSourceId: 7,
          referenceStartMs: 400_000,
          referenceEndMs: 1_000_000,
          sources: [
            {
              sourceId: 8,
              runs: [
                { referenceStartMs: 400_000, positionsMs: [320_000, 330_000, 340_000] },
                { referenceStartMs: 430_000, positionsMs: [320_000, 330_000, 340_000, 350_000] },
              ],
              invalid: [{ referenceStartMs: 900_000, referenceEndMs: 1_000_000 }],
            },
          ],
        },
      ],
    };
    const from = { ...b, sourceId: 8 };
    const to = { ...a, sourceId: 7 };
    // B 330초는 A 의 첫째 판(410)과 둘째 판(440) 양쪽에 걸린다 → 첫째 판
    assert.equal(sameSourceMoment(330, from, to, alignments), 410);
    // A 의 둘째 판 440 → B 330
    assert.equal(sameSourceMoment(440, to, from, alignments), 330);
    // 무효 구간이면 악장 안 비율, 1악장(지도 없음)은 지금 규칙(띠 안 비율)
    assert.equal(sameSourceMoment(950, to, from, alignments), 320 + (550 / 600) * 500);
    assert.equal(sameSourceMoment(130, to, from, alignments), 235);
  });

  test('단악장 곡(악장 없음)은 작품 단위 지도로 맞추고, 지도가 없으면 예전 규칙', () => {
    // A(원본 7)가 기준. 작품 0~1000 을 B(원본 8) 20~820 에 맞춘 지도: A 100초 간격 ↔ B 앞쪽이 빠르다
    const alignments: MediaAlignmentSet = {
      pieceId: 1,
      stepMs: 100_000,
      parts: [],
      work: {
        partId: WORK_PART_ID,
        referenceSourceId: 7,
        referenceStartMs: 0,
        referenceEndMs: 1_000_000,
        sources: [
          {
            sourceId: 8,
            runs: [
              {
                referenceStartMs: 0,
                positionsMs: [
                  20_000, 50_000, 80_000, 110_000, 200_000, 300_000, 400_000, 500_000, 600_000,
                  700_000, 820_000,
                ],
              },
            ],
            invalid: [{ referenceStartMs: 800_000, referenceEndMs: 1_000_000 }],
          },
        ],
      },
    };
    const single = (side: MomentSide, sourceId: number): MomentSide => ({
      ...side,
      parts: [],
      sourceId,
    });
    const to = single(b, 8);
    const from = single(a, 7);
    // 띠 밖(A 300초) → 지도 110초(작품 안 비율이면 260초)
    assert.equal(sameSourceMoment(300, from, to, alignments), 110);
    // 띠 안(A 130초)도 지도가 먼저 → 50~80 사이 59
    assert.equal(sameSourceMoment(130, from, to, alignments), 59);
    // 거꾸로: B 200초 → A 400초
    assert.equal(sameSourceMoment(200, to, from, alignments), 400);
    // 무효 구간이면 작품 안 비율
    assert.equal(sameSourceMoment(900, from, to, alignments), 20 + 0.9 * 800);
    // 지도가 없으면 예전 규칙(띠 밖은 작품 안 비율)
    assert.equal(sameSourceMoment(300, from, to, { ...alignments, work: null }), 260);
    // 한쪽만 악장이 있으면 작품 단위 지도를 쓰지 않는다
    assert.equal(sameSourceMoment(300, { ...from, parts: a.parts }, to, alignments), 260);
  });

  test('원본 파일 정보가 없거나 작품 밖이면 null(띠 시작)', () => {
    assert.equal(sameSourceMoment(700, a, { ...b, work: null, parts: [] }), null);
    assert.equal(sameSourceMoment(1_200, { ...a, parts: [] }, b), null);
    assert.equal(sameSourceMoment(Number.NaN, a, b), null);
  });
});
