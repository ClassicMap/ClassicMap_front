import { useFileLengthShown } from '@/features/compare/hooks/use-file-length-shown';
import {
  excerptModel,
  movementModel,
  type StaffModel,
  type StaffSector,
} from '@/features/compare/lib/staff-layout';
import { isWholeWorkSector, primaryCredit } from '@/lib/data/comparison';
import { partAt, placeMovements } from '@/lib/data/movement-staff';
import { fullPieceTargetOf } from '@/lib/data/shown-length';
import { useComparePlayer } from '@/lib/player/compare-player-store';
import { isPlayablePerformance } from '@/lib/player/compare-track';
import { useAllSectorPerformances } from '@/lib/query/hooks/use-comparison-performances';
import type {
  ComparisonPerformance,
  ComparisonSector,
  MediaPartInfo,
  MediaRange,
} from '@/types/models';

export type StaffModelState =
  | { status: 'loading' }
  /** 오선에 올릴 것이 없다. 칩 줄로 되돌린다 */
  | { status: 'none' }
  | {
      status: 'ready';
      model: StaffModel;
      /** 오선 축의 악장 이름 칸(빠르기말). 전곡 모드는 원본의 악장, 발췌는 구간의 악장 */
      parts: ReadonlyMap<number, MediaPartInfo>;
    };

/**
 * 구간 오선에 올릴 것을 정한다(설계 문서 4.7.5).
 * 기준 연주가 원본 파일로 작품 전체를 틀면 그 원본의 악장 칸(전곡 모드), 아니면 같은 원본 영상 안의
 * 발췌 구간 블록. 기준 연주에만 전곡이 없으면 고른 구간에서 전곡이 있는 첫 연주의 악장 칸을 빌린다
 * (발췌 블록은 악장 경계가 어림값이다). 구간 연주 목록을 다 받기 전에는 loading 이라 칩 줄이 잠깐 떴다 사라지지 않는다
 */
export function useStaffModel(
  sectors: readonly ComparisonSector[],
  activeSectorId: number | undefined,
  reference: ComparisonPerformance | undefined
): StaffModelState {
  const queries = useAllSectorPerformances(sectors.map((sector) => sector.id));
  const fileShown = useFileLengthShown();
  // 원본 파일을 작품 창으로 듣는 동안은 지금 악장을 칠한다(구간 선택은 그대로)
  const playingPartId = useComparePlayer((state) => {
    const { current, source } = state;
    if (!current || source?.kind !== 'file' || source.window.kind !== 'work') return null;
    if (!sectors.some((sector) => sector.id === current.sectorId)) return null;
    return partAt(current.media?.parts ?? [], state.sourceSec * 1000);
  });

  if (sectors.length === 0 || queries.some((query) => query.isLoading)) {
    return { status: 'loading' };
  }
  const staffSectors: StaffSector[] = sectors.map((sector) => ({
    id: sector.id,
    partId: sector.part?.partId ?? null,
    whole: isWholeWorkSector(sector),
  }));
  const excerpts = sectors
    .map((sector, index) => ({ sector, list: queries[index]?.data ?? [] }))
    .filter(({ sector }) => !isWholeWorkSector(sector));

  const here = queries[sectors.findIndex((sector) => sector.id === activeSectorId)]?.data ?? [];
  const full = fullPieceTargetOf(reference, here.filter(isPlayablePerformance), fileShown);
  if (full) {
    const { performance: basis, media } = full;
    const layout = placeMovements(
      media,
      excerpts.map(({ sector, list }) => ({
        id: sector.id,
        partId: sector.part?.partId ?? null,
        band: bandOf(
          sector.id === basis.sectorId
            ? basis
            : list.find((item) => item.sourceId === basis.sourceId)
        ),
      })),
      activeSectorId,
      playingPartId
    );
    if (layout) {
      return {
        status: 'ready',
        model: {
          ...movementModel(layout, staffSectors, activeSectorId),
          borrowedAxis: basis.id !== reference?.id,
        },
        parts: new Map(media.parts.map((part) => [part.partId, part])),
      };
    }
  }

  // 기준 연주와 같은 원본 영상의 구간만 놓는다. 다른 영상의 시각은 같은 축에 올릴 수 없다
  const referenceArtist = reference ? primaryCredit(reference)?.artistId : undefined;
  const sourceId = sourceForStaff(excerpts, activeSectorId, reference, referenceArtist);
  const clips = excerpts.flatMap(({ sector, list }) => {
    const match = list.find((item) => item.sourceId === sourceId);
    return match
      ? [
          {
            sectorId: sector.id,
            partId: sector.part?.partId ?? null,
            notationPartId: sector.part?.notationPartId ?? null,
            startMs: match.startMs,
            endMs: match.endMs,
          },
        ]
      : [];
  });
  const model = excerptModel(clips, staffSectors, activeSectorId);
  if (!model) return { status: 'none' };
  const parts = new Map<number, MediaPartInfo>();
  for (const sector of sectors) if (sector.part) parts.set(sector.part.partId, sector.part);
  return { status: 'ready', model, parts };
}

/**
 * 오선의 시간 축으로 쓸 원본 영상. 기준 연주의 영상이 발췌 구간을 둘 이상 담으면 그것을,
 * 아니면 같은 연주자의 영상, 그것도 아니면 발췌 구간을 가장 많이 담은 영상(같으면 지금 구간을 담은 쪽)을 쓴다
 */
function sourceForStaff(
  parts: readonly { sector: ComparisonSector; list: readonly ComparisonPerformance[] }[],
  activeSectorId: number | undefined,
  reference: ComparisonPerformance | undefined,
  referenceArtist: number | undefined
): number | undefined {
  const counts = new Map<number, number>();
  for (const { list } of parts) {
    for (const id of new Set(list.map((item) => item.sourceId)))
      counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const enough = (id: number | undefined) =>
    id !== undefined && (counts.get(id) ?? 0) >= Math.min(2, parts.length);
  if (enough(reference?.sourceId)) return reference?.sourceId;
  const sameArtist = parts
    .flatMap(({ list }) => list)
    .find(
      (item) =>
        referenceArtist !== undefined &&
        primaryCredit(item)?.artistId === referenceArtist &&
        enough(item.sourceId)
    );
  if (sameArtist) return sameArtist.sourceId;
  const holdsActive = new Set(
    parts
      .filter(({ sector }) => sector.id === activeSectorId)
      .flatMap(({ list }) => list.map((item) => item.sourceId))
  );
  // 구간을 가장 많이 담은 영상. 고른 구간을 담았는지는 같을 때만 본다(고른 구간만 담은 영상을 축으로
  // 삼으면 오선이 구간 하나로 줄어 칩 줄로 되돌아간다. 고른 구간은 「오선 밖」 칩으로 남는다)
  const score = (id: number) => (counts.get(id) ?? 0) * 2 + (holdsActive.has(id) ? 1 : 0);
  let best: number | undefined;
  for (const id of counts.keys()) if (best === undefined || score(id) > score(best)) best = id;
  return best;
}

function bandOf(performance: ComparisonPerformance | undefined): MediaRange | null {
  return performance ? { startMs: performance.startMs, endMs: performance.endMs } : null;
}
