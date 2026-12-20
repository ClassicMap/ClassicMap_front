import { clipDurationMs } from '@/lib/data/comparison';
import { movementCurveOf, ratioIn } from '@/lib/data/movement-loudness';
import { bandPlayhead, useComparePlayer } from '@/lib/player/compare-player-store';
import { clipSecondsAt } from '@/lib/player/play-position';
import type { ComparisonPerformance, LoudnessProfile, MediaRange } from '@/types/models';

export interface PerformanceCurveView {
  loudness: LoudnessProfile;
  /** 악장 곡선 위 이 구간(하이라이트 띠)의 자리(진행률 0~1). 띠 곡선이면 undefined */
  band: { start: number; end: number } | undefined;
  /** 지금 듣는 연주의 진행률. 곡선 밖이면 undefined */
  playhead: number | undefined;
  /** 이어 들을 자리의 진행률 */
  resumeAt: number | undefined;
  /** 악장 곡선이면 그 범위(원본 좌표 ms). 띠 곡선이면 null */
  range: MediaRange | null;
}

/**
 * 연주 카드의 곡선. 그 구간 화면이 악장 곡선을 그리면(`movement`, `movementCurvesShown`) 띠가 든 악장 전체를,
 * 아니면 띠 곡선을 그린다. 재생 위치·이어 들을 자리를 그 곡선의 좌표로 맞춘다
 */
export function usePerformanceCurve(
  performance: ComparisonPerformance,
  active: boolean,
  movementCurves: boolean
): PerformanceCurveView | null {
  const movement = movementCurveOf(performance, movementCurves);
  const range = movement?.range ?? null;
  const playhead = useComparePlayer((state) => {
    if (!active) return undefined;
    if (!range) return bandPlayhead(state);
    return state.source ? ratioIn(range, state.sourceSec * 1000) : undefined;
  });
  // 기억해 둔 위치는 원본 좌표다. 띠 곡선이면 이 클립의 초로 바꾼다(띠 밖이면 0)
  const saved = useComparePlayer((state) => state.positions[performance.id]);

  if (movement && range) {
    return {
      loudness: movement.profile,
      band: bandIn(range, performance.media?.highlight),
      playhead,
      resumeAt: !active && saved !== undefined ? ratioIn(range, saved * 1000) : undefined,
      range,
    };
  }
  if (!performance.loudness) return null;
  const durationMs = clipDurationMs(performance);
  const savedSec = saved === undefined ? undefined : clipSecondsAt(saved, performance);
  return {
    loudness: performance.loudness,
    band: undefined,
    playhead,
    resumeAt:
      !active && savedSec !== undefined && durationMs > 0
        ? (savedSec * 1000) / durationMs
        : undefined,
    range: null,
  };
}

/** 이 구간 띠를 악장 범위 안으로 잘라 0~1 로. 띠가 악장 밖으로 넘쳐도 겹친 만큼은 그린다. 안 겹치면 없음 */
function bandIn(
  range: MediaRange,
  highlight: { startMs: number; endMs: number } | null | undefined
): { start: number; end: number } | undefined {
  if (!highlight) return undefined;
  const from = Math.max(range.startMs, highlight.startMs);
  const to = Math.min(range.endMs, highlight.endMs);
  if (to <= from) return undefined;
  const start = ratioIn(range, from);
  const end = ratioIn(range, to);
  return start !== undefined && end !== undefined ? { start, end } : undefined;
}
