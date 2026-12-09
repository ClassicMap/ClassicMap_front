/// <reference types="node" />
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import type { ComparePlayerMedia, ComparePlayerTrack } from '@/lib/player/compare-player-store';
import { continueOffered } from '@/lib/player/play-window';

/** 띠 100~160초, 작품 50~300초, 원본 파일 하나(0초부터). 미디어 초 = 원본 초다. 대기열 띠 창은 100~161.5초 */
const track: ComparePlayerTrack = {
  performanceId: 9,
  pieceId: 90,
  composerId: 1,
  sectorId: 900,
  pieceTitle: '곡',
  sectorName: '구간',
  artistId: null,
  artistName: '연주자',
  artistImageUrl: null,
  durationSec: 60,
  startMs: 100_000,
  endMs: 160_000,
  media: {
    files: [{ url: 'https://example.test/full.mp4', sourceStartMs: 0, sourceEndMs: 400_000 }],
    band: { startMs: 100_000, endMs: 160_000 },
    work: { startMs: 50_000, endMs: 300_000 },
    part: null,
    parts: [],
  },
};

describe('「계속 듣기」를 띄울 때', () => {
  const file = {
    kind: 'file' as const,
    url: 'https://example.test/full.mp4',
    offsetSec: 0,
    band: { fromSec: 100, toSec: 160 },
    window: { fromSec: 100, toSec: 161.5, kind: 'band' as const },
    path: 'list' as const,
  };

  test('띠 끝 3초 전부터 창 끝 전까지', () => {
    assert.equal(continueOffered(file, 156.9, track.media), false);
    assert.equal(continueOffered(file, 157, track.media), true);
    assert.equal(continueOffered(file, 161.4, track.media), true);
    assert.equal(continueOffered(file, 161.5, track.media), false);
  });

  test('클립·작품 창·파일이 작품 끝을 덮지 않으면 띄우지 않는다', () => {
    assert.equal(continueOffered({ ...file, kind: 'clip' }, 158, track.media), false);
    assert.equal(
      continueOffered(
        { ...file, window: { fromSec: 50, toSec: 300, kind: 'work' } },
        158,
        track.media
      ),
      false
    );
    const short = {
      ...track.media!,
      files: [{ url: file.url, sourceStartMs: 0, sourceEndMs: 200_000 }],
    };
    assert.equal(continueOffered(file, 158, short), false);
    assert.equal(continueOffered(file, 158, null), false);
  });

  test('창 끝 뒤에 작품이 5초 넘게 남지 않으면 띄우지 않는다(띠가 작품 끝에 붙음)', () => {
    const media = (workEndMs: number) => ({
      ...track.media!,
      work: { startMs: 50_000, endMs: workEndMs },
    });
    // 띠가 작품 끝에 붙으면 창 끝도 작품 끝(160초)이다
    const atEnd = { ...file, window: { fromSec: 100, toSec: 160, kind: 'band' as const } };
    assert.equal(continueOffered(atEnd, 158, media(160_000)), false);
    // 작품 끝이 띠 끝 1초 뒤: 창 끝 161초, 남은 게 0초
    const short = { ...file, window: { fromSec: 100, toSec: 161, kind: 'band' as const } };
    assert.equal(continueOffered(short, 158, media(161_000)), false);
    // 창 끝(161.5초) 뒤 4.9초만 남음 → 띄우지 않음, 5초 남음 → 띄움
    assert.equal(continueOffered(file, 158, media(166_400)), false);
    assert.equal(continueOffered(file, 158, media(166_500)), true);
  });
});

describe('「계속 듣기」 누르기', () => {
  let comparePlayer: typeof import('@/lib/player/compare-player-store').comparePlayer;
  const calls: string[] = [];
  let id = 9;
  const handle = (): ComparePlayerMedia => ({
    performanceId: id,
    play: () => calls.push('play'),
    pause: () => calls.push('pause'),
    seek: (seconds) => calls.push(`seek:${seconds}`),
    applyVolume: (volume, muted) => calls.push(`volume:${volume.toFixed(2)}:${muted}`),
  });

  before(async () => {
    globalThis.fetch = () => new Promise<Response>(() => undefined);
    const { queryClient } = await import('@/lib/query/client');
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
    process.env.EXPO_PUBLIC_FULL_MEDIA = 'on';
    const scope = globalThis as Record<string, unknown>;
    scope.__TEST_PLATFORM_OS = 'web';
    const values = new Map<string, string>();
    scope.window = {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
        removeItem: (key: string) => void values.delete(key),
      },
      addEventListener: () => undefined,
    };
    scope.document = { addEventListener: () => undefined, visibilityState: 'visible' };
    ({ comparePlayer } = await import('@/lib/player/compare-player-store'));
  });

  after(() => comparePlayer.close());

  /** 시험마다 다른 연주로 대기열에서 틀어 at 초까지 자연 재생한 상태(앞 시험의 창 끝 처리가 남지 않게) */
  function playTo(at: number) {
    id += 1;
    comparePlayer.select({ ...track, performanceId: id }, { play: true, path: 'list' });
    comparePlayer.registerMedia(handle());
    comparePlayer.reportPlaying(id, true);
    progressTo(at - 3, at);
    calls.length = 0;
  }

  function progressTo(from: number, to: number) {
    for (let sec = from; sec <= to; sec += 0.5) comparePlayer.reportProgress(id, sec, 400);
  }

  test('창을 작품 끝까지 늘리고 위치는 그대로 둔다', () => {
    playTo(158);
    comparePlayer.continueListening();
    const state = comparePlayer.getState();
    assert.deepEqual(state.source?.window, { fromSec: 100, toSec: 300, kind: 'work' });
    assert.equal(state.sourceSec, 158);
    assert.deepEqual(state.progress, { current: 58, duration: 200 });
    assert.equal(calls.filter((call) => call.startsWith('seek')).length, 0);
  });

  test('늘린 뒤에는 옛 창 끝을 지나도 멈추지 않고, 작품 끝에서 멈춘다(다음 곡 없음)', () => {
    playTo(158);
    comparePlayer.continueListening();
    progressTo(160, 163);
    assert.equal(calls.includes('pause'), false);
    assert.equal(comparePlayer.getState().playing, true);
    progressTo(298, 301);
    assert.equal(calls.includes('pause'), true);
  });

  test('누르지 않으면 띠 창 끝에서 멈춘다(다음 곡 없음)', () => {
    playTo(158);
    progressTo(160, 163);
    assert.equal(calls.includes('pause'), true);
  });

  test('띠 끝 페이드 중에 누르면 소리를 되돌린다', () => {
    playTo(158);
    progressTo(158.5, 160.5);
    calls.length = 0;
    comparePlayer.continueListening();
    const { volume, muted } = comparePlayer.getState();
    assert.equal(calls.at(-1), `volume:${volume.toFixed(2)}:${muted}`);
    assert.equal(comparePlayer.getState().source?.window.kind, 'work');
  });

  test('띠 끝 3초 전보다 앞이면 아무것도 하지 않는다', () => {
    playTo(150);
    comparePlayer.continueListening();
    assert.equal(comparePlayer.getState().source?.window.kind, 'band');
  });
});
