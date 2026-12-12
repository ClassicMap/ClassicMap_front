import { clipDurationMs } from '@/lib/data/comparison';
import type { ComparisonPerformance, MediaRange, PerformanceMedia } from '@/types/models';

/**
 * 파일 하나가 작품 전체를 덮는지. 재생 스토어 `decideSource` 가 원본 파일로 트는 조건과 같다
 * (전곡 모드의 길이·오선·「전곡 듣기」·악장 곡선이 모두 이 판정을 쓴다)
 */
export function coversWork(media: PerformanceMedia): boolean {
  const { work } = media;
  return media.files.some(
    (file) => file.sourceStartMs <= work.startMs && work.endMs <= file.sourceEndMs
  );
}

/** 원본 파일로 틀 때 카드·곡선이 보여 줄 범위(원본 좌표 ms): 띠가 든 악장, 악장을 모르면 작품 */
export function shownRangeMs(media: Pick<PerformanceMedia, 'part' | 'work'>): MediaRange {
  return media.part ?? media.work;
}

/**
 * 이 연주를 비교 화면에서 원본 파일로 트는지: 전곡 모드(`fileShown`)이고 파일 하나가 작품을 덮을 때.
 * 그때만 원본 파일 기준으로 그린다
 */
export function fileMediaOf(
  performance: Pick<ComparisonPerformance, 'media'>,
  fileShown: boolean
): PerformanceMedia | null {
  const media = performance.media;
  return fileShown && media && coversWork(media) ? media : null;
}

/**
 * 「전곡 듣기」가 틀 연주. 지금 연주(`current`)가 원본 파일로 작품 전체를 덮으면 그 연주,
 * 아니면 후보(지금 구간의 재생 가능 연주) 중 덮는 첫 연주다. 일부 연주자만 전곡이 있는 곡에서
 * 하이라이트만 있는 연주가 먼저 골라져 있어도 단추가 보이게 한다. 누르면 그 연주로 바꿔 튼다
 */
export function fullPieceTargetOf<P extends Pick<ComparisonPerformance, 'media'>>(
  current: P | undefined,
  candidates: readonly P[],
  fileShown: boolean
): { performance: P; media: PerformanceMedia } | null {
  for (const performance of current ? [current, ...candidates] : candidates) {
    const media = fileMediaOf(performance, fileShown);
    if (media) return { performance, media };
  }
  return null;
}

/**
 * 연주 카드·목록에 적을 길이(ms). 비교 화면에서 고르면 원본 파일로 작품 끝까지 트는 연주(`fileShown`)는
 * 재생바처럼 띠가 든 악장 길이를, 악장을 모르면 작품 길이를 쓴다. 그 밖에는 하이라이트(클립) 길이다.
 * 원본 파일로 트는지는 재생 스토어 `decideSource` 와 같게 파일 하나가 작품 전체를 덮는지로 본다
 */
export function shownLengthMs(
  performance: Pick<ComparisonPerformance, 'startMs' | 'endMs' | 'media'>,
  fileShown: boolean
): number {
  const media = fileMediaOf(performance, fileShown);
  if (!media) return clipDurationMs(performance);
  const range = shownRangeMs(media);
  return Math.max(0, range.endMs - range.startMs);
}
