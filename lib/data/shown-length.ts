import { clipDurationMs } from '@/lib/data/comparison';
import type { ComparisonPerformance } from '@/types/models';

/**
 * 연주 카드·목록에 적을 길이(ms). 비교 화면에서 고르면 원본 파일로 작품 끝까지 트는 연주(`fileShown`)는
 * 재생바처럼 띠가 든 악장 길이를, 악장을 모르면 작품 길이를 쓴다. 그 밖에는 하이라이트(클립) 길이다.
 * 원본 파일로 트는지는 재생 스토어 `decideSource` 와 같게 파일 하나가 작품 전체를 덮는지로 본다
 */
export function shownLengthMs(
  performance: Pick<ComparisonPerformance, 'startMs' | 'endMs' | 'media'>,
  fileShown: boolean
): number {
  const media = performance.media;
  if (!fileShown || !media) return clipDurationMs(performance);
  const { work } = media;
  const covered = media.files.some(
    (file) => file.sourceStartMs <= work.startMs && work.endMs <= file.sourceEndMs
  );
  if (!covered) return clipDurationMs(performance);
  const range = media.part ?? work;
  return Math.max(0, range.endMs - range.startMs);
}
