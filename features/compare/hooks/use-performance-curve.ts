import { useFileLengthShown } from '@/features/compare/hooks/use-file-length-shown';
import { clipDurationMs } from '@/lib/data/comparison';
import { movementCurveOf, ratioIn } from '@/lib/data/movement-loudness';
import { bandPlayhead, useComparePlayer } from '@/lib/player/compare-player-store';
import { clipSecondsAt } from '@/lib/player/play-position';
import type { ComparisonPerformance, LoudnessProfile, MediaRange } from '@/types/models';

export interface PerformanceCurveView {
  loudness: LoudnessProfile;
  /** 들을 곳(곡선 처음부터 잰 ms) */
  marks: number[] | undefined;
  /** 지금 듣는 연주의 진행률. 곡선 밖이면 undefined */
  playhead: number | undefined;
  /** 이어 들을 자리의 진행률 */
  resumeAt: number | undefined;
  /** 악장 곡선이면 그 범위(원본 좌표 ms). 띠 곡선이면 null */
  range: MediaRange | null;
}

/**
 * 연주 카드의 곡선. 전곡 모드이고 원본 곡선(`media.loudness`)이 있으면 띠가 든 악장 전체를,
 * 아니면 지금처럼 띠 곡선을 그린다. 재생 위치·들을 곳·이어 들을 자리를 그 곡선의 좌표로 맞춘다
 */
export function usePerformanceCurve(
  performance: ComparisonPerformance,
  active: boolean
): PerformanceCurveView | null {
  const fileShown = useFileLengthShown();
  const movement = movementCurveOf(performance, fileShown);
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
      marks: performance.note?.fileMoments.flatMap((moment) => {
        const ratio = ratioIn(range, moment.atMs);
        return ratio === undefined ? [] : [moment.atMs - range.startMs];
      }),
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
    marks: performance.note?.moments.map((moment) => moment.offsetMs),
    playhead,
    resumeAt:
      !active && savedSec !== undefined && durationMs > 0
        ? (savedSec * 1000) / durationMs
        : undefined,
    range: null,
  };
}
