import type { FollowSide, FollowWindows } from '@/features/compare/lib/focus-follow';
import {
  alignedMoment,
  type AlignedWindow,
  repeatJumps,
  sharedPart,
} from '@/lib/player/media-alignment';
import type { MediaAlignmentSet, MediaLoudness, MediaRange } from '@/types/models';

/**
 * 전곡 1:1 음량 곡선의 공통 가로축. 두 연주를 같은 마디끼리 겹쳐 보이게 정렬 지도의 기준 시각을 축으로 쓴다.
 * 기준에만 있는 반복은 축에 들어 있어서, 반복을 접은 연주는 그 자리에서 같은 곡선이 한 번 더 나온다(재생바의
 * 늘인 축과 같다). 지도가 없으면 두 악장의 진행률(0~1)을 축으로 쓴다. 시각은 모두 원본 좌표 ms 다
 */

export interface CurveAxis {
  /** 축 범위. 지도가 있으면 기준 시각(ms), 없으면 0~1 */
  range: MediaRange;
  /** 지도의 기준 원본 창. null 이면 축은 진행률 */
  reference: AlignedWindow | null;
}

export function curveAxisOf(
  set: MediaAlignmentSet | null | undefined,
  windows: FollowWindows
): CurveAxis {
  const part = sharedPart(set, windows.a, windows.b);
  if (!part) return { range: { startMs: 0, endMs: 1 }, reference: null };
  const range = { startMs: part.referenceStartMs, endMs: part.referenceEndMs };
  return { range, reference: { sourceId: part.referenceSourceId, partId: part.partId, range } };
}

function ratioIn(range: MediaRange, value: number): number {
  const length = range.endMs - range.startMs;
  return length > 0 ? Math.min(1, Math.max(0, (value - range.startMs) / length)) : 0;
}

/** 축 위 `x` 에서 이 연주(창)의 원본 시각 */
export function sourceMsAt(
  set: MediaAlignmentSet | null | undefined,
  axis: CurveAxis,
  window: AlignedWindow,
  x: number
): number {
  if (axis.reference) return alignedMoment(set, axis.reference, x, window).ms;
  const ratio = ratioIn(axis.range, x);
  return window.range.startMs + ratio * (window.range.endMs - window.range.startMs);
}

/** 이 연주(창)의 원본 시각이 놓이는 축 위 자리. 여러 판에 걸리면 `near`(기준 시각)에 가까운 판, 없으면 첫째 판 */
export function axisAt(
  set: MediaAlignmentSet | null | undefined,
  axis: CurveAxis,
  window: AlignedWindow,
  sourceMs: number,
  near?: number | null
): number {
  if (axis.reference) return alignedMoment(set, window, sourceMs, axis.reference, near).ms;
  const ratio = ratioIn(window.range, sourceMs);
  return axis.range.startMs + ratio * (axis.range.endMs - axis.range.startMs);
}

/**
 * 축의 `domain` 을 고른 간격 `count` 점으로 나눠 이 연주의 음량(dB, 파일 가장 센 곳 0dB)을 뽑는다.
 * 점마다 그 칸에 드는 원래 점들의 평균이라, 줄여 그려도 짧게 튄 값에 끌리지 않는다. 곡선이 없는 자리는 null
 */
export function sampleCurve(
  loudness: MediaLoudness,
  set: MediaAlignmentSet | null | undefined,
  axis: CurveAxis,
  window: AlignedWindow,
  domain: MediaRange,
  count: number
): (number | null)[] {
  const { stepMs, startMs, curveRelDb: source } = loudness;
  const last = source.length - 1;
  const gap = count > 1 ? (domain.endMs - domain.startMs) / (count - 1) : 0;
  const valueAt = (ms: number): number | null => {
    const position = (ms - startMs) / stepMs;
    if (position < -1 || position > last + 1) return null;
    const clamped = Math.min(last, Math.max(0, position));
    const lower = Math.floor(clamped);
    const upper = Math.min(last, lower + 1);
    return source[lower] + (source[upper] - source[lower]) * (clamped - lower);
  };
  return Array.from({ length: count }, (_, index) => {
    const x = domain.startMs + index * gap;
    const from = sourceMsAt(set, axis, window, x - gap / 2);
    const to = sourceMsAt(set, axis, window, x + gap / 2);
    const low = Math.ceil((Math.min(from, to) - startMs) / stepMs);
    const high = Math.floor((Math.max(from, to) - startMs) / stepMs);
    let sum = 0;
    let seen = 0;
    for (let point = Math.max(0, low); point <= Math.min(last, high); point += 1) {
      sum += source[point];
      seen += 1;
    }
    return seen > 0 ? sum / seen : valueAt(sourceMsAt(set, axis, window, x));
  });
}

/**
 * 반복을 접은 연주(`side`)가 상대 반복에 맞춰 같은 곡선을 한 번 더 내는 축 위 범위. 상대도 접었거나 지도가 없으면 빈 배열
 */
export function replayedOnAxis(
  set: MediaAlignmentSet | null | undefined,
  axis: CurveAxis,
  windows: FollowWindows,
  side: FollowSide
): MediaRange[] {
  if (!axis.reference) return [];
  return repeatJumps(set, windows[side], windows[side === 'a' ? 'b' : 'a']).map((jump) => ({
    startMs: jump.referenceMs,
    endMs: jump.replayEndReferenceMs,
  }));
}
