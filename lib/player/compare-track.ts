import { clipDurationMs, primaryCredit } from '@/lib/data/comparison';
import { t } from '@/lib/i18n';
import type { ComparePlayerTrack } from '@/lib/player/compare-player-store';
import { trackMediaFrom } from '@/lib/player/play-window';
import type { ComparisonPerformance } from '@/types/models';

/** 재생 규칙: 클립이 준비된 연주만 재생 UI를 둔다 (clipStatus !== 'ready'는 재생하지 않는다) */
export function isPlayablePerformance(performance: ComparisonPerformance): boolean {
  return performance.clipStatus === 'ready' && Boolean(performance.clipUrl);
}

/** 비교 연주를 재생 스토어의 트랙으로. 사진은 카탈로그·크레딧에서 아는 것만 넘긴다 */
export function trackFromPerformance(
  performance: ComparisonPerformance,
  imageUrl: string | null
): ComparePlayerTrack {
  const credit = primaryCredit(performance);
  return {
    performanceId: performance.id,
    sourceId: performance.sourceId,
    pieceId: performance.pieceId,
    composerId: performance.composerId,
    sectorId: performance.sectorId,
    pieceTitle: performance.pieceTitle,
    sectorName: performance.sectorName,
    artistId: credit?.artistId ?? null,
    artistName: credit?.artistName ?? t('연주자 정보 없음'),
    artistImageUrl: imageUrl,
    durationSec: clipDurationMs(performance) / 1000,
    clipUrl: performance.clipUrl,
    videoId: performance.videoId,
    videoStartMs: performance.videoStartMs,
    videoEndMs: performance.videoEndMs,
    startMs: performance.startMs,
    endMs: performance.endMs,
    alignment: performance.alignment,
    // 데이터만 싣는다. 원본 파일로 틀지는 고를 때 스토어가 스위치를 보고 정한다
    media: trackMediaFrom(performance.media),
    names: {
      pieceTitle: performance.names?.pieceTitle,
      sectorName: performance.names?.sectorName,
      artistName: credit?.names?.artistName,
    },
  };
}
