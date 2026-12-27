import type { MovementView } from '@/features/player/hooks/use-movement-view';
import { isWholeWorkSector } from '@/lib/data/comparison';
import { isHighlightBand } from '@/lib/player/movement-view';
import type { SecRange } from '@/lib/player/play-window';
import {
  useAllSectorPerformances,
  usePieceComparisonSectors,
} from '@/lib/query/hooks/use-comparison-performances';

/** 지금 듣는 원본 안의 구간 띠 하나(원본 좌표 초) */
export interface SourceBand extends SecRange {
  sectorId: number;
  name: string;
  /** 고른(트랙의) 구간인지 */
  own: boolean;
  /** 악장 일부만 덮는 하이라이트. 전곡·악장 전체 구간이면 false */
  highlight: boolean;
}

export interface BandTrack {
  sectorId: number;
  sectorName: string;
  sourceId?: number;
  pieceId: number;
}

/**
 * 지금 듣는 원본에 든 구간 띠: 트랙 자기 띠가 맨 앞, 이 작품의 다른 구간 띠가 그 뒤(전곡 구간은 뺀다).
 * 재생 막대의 띠·구간 이름·하이라이트 알약이 같은 것을 쓴다. 원본 파일로 들을 때만 구간 목록을 부르고,
 * 구간 연주는 비교 화면과 같은 캐시를 쓴다. `known` 은 다른 구간 띠까지 다 받았는지
 */
export function useSourceBands(
  track: BandTrack | null,
  view: MovementView | null
): { bands: SourceBand[]; known: boolean } {
  const sectors = usePieceComparisonSectors(view ? track?.pieceId : undefined);
  const list = view ? (sectors.data ?? []) : [];
  const queries = useAllSectorPerformances(list.map((sector) => sector.id));
  if (!track || !view) return { bands: [], known: false };

  const bandOf = (sectorId: number, name: string, range: SecRange, own: boolean): SourceBand => ({
    sectorId,
    name,
    fromSec: range.fromSec,
    toSec: range.toSec,
    own,
    highlight: isHighlightBand(view.parts, view.range, range),
  });
  const others = list.flatMap((sector, index) => {
    if (sector.id === track.sectorId || isWholeWorkSector(sector)) return [];
    const match = (queries[index]?.data ?? []).find(
      (performance) => track.sourceId !== undefined && performance.sourceId === track.sourceId
    );
    if (!match) return [];
    const range = { fromSec: match.startMs / 1000, toSec: match.endMs / 1000 };
    return [bandOf(sector.id, sector.sectorName, range, false)];
  });
  return {
    bands: [bandOf(track.sectorId, track.sectorName, view.band, true), ...others],
    known: sectors.isSuccess && queries.every((query) => query.isSuccess),
  };
}
