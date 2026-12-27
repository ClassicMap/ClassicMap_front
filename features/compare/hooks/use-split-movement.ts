import { splitMovementSections } from '@/features/compare/lib/split-movement';
import { isWholeWorkSector, primaryCredit } from '@/lib/data/comparison';
import { useAllSectorPerformances } from '@/lib/query/hooks/use-comparison-performances';
import type { ComparisonPiecePerformer, ComparisonSector } from '@/types/models';

export interface SplitSection {
  sector: ComparisonSector;
  /** 이 구간의 대표 연주자(받은 순서, 겹치지 않게) */
  performers: ComparisonPiecePerformer[];
}

/**
 * 고른 구간과 같은 악장인데 연주자가 갈리는 구간들(카덴차 두 판 등). 갈리지 않으면 빈 목록.
 * 구간 연주는 오선(`useStaffModel`)이 이미 받는 것과 같은 캐시를 쓰고, 다 받기 전에는 빈 목록이다
 */
export function useSplitMovement(
  sectors: readonly ComparisonSector[],
  activeSectorId: number | undefined
): SplitSection[] {
  const active = sectors.find((sector) => sector.id === activeSectorId);
  const partId = active?.part?.partId ?? null;
  const same = sectors.filter(
    (sector) => partId !== null && !isWholeWorkSector(sector) && sector.part?.partId === partId
  );
  // 구간이 하나뿐인 악장은 볼 것이 없다
  const candidates = same.length >= 2 ? same : [];
  const queries = useAllSectorPerformances(candidates.map((sector) => sector.id));
  if (candidates.length === 0 || queries.some((query) => !query.data)) return [];

  const sections = candidates.map((sector, index) => ({
    sector,
    performers: performersOf(queries[index]?.data ?? []),
  }));
  const shown = new Set(
    splitMovementSections(
      sections.map(({ sector, performers }) => ({
        id: sector.id,
        partId,
        whole: false,
        artistIds: performers.map((performer) => performer.artistId),
      })),
      activeSectorId
    )
  );
  return sections.filter(({ sector }) => shown.has(sector.id));
}

function performersOf(
  performances: readonly Parameters<typeof primaryCredit>[0][]
): ComparisonPiecePerformer[] {
  const performers = new Map<number, ComparisonPiecePerformer>();
  for (const performance of performances) {
    const credit = primaryCredit(performance);
    if (!credit || performers.has(credit.artistId)) continue;
    performers.set(credit.artistId, {
      artistId: credit.artistId,
      artistName: credit.artistName,
      imageUrl: credit.imageUrl ?? null,
    });
  }
  return [...performers.values()];
}
