import {
  useAllSectorPerformances,
  usePieceComparisonSectors,
} from '@/lib/query/hooks/use-comparison-performances';
import { useComparePlayer } from '@/lib/player/compare-player-store';
import { activeMoment, mergeFileMoments } from '@/lib/player/movement-view';
import type { FileMoment } from '@/types/models';
import * as React from 'react';

const NONE: readonly FileMoment[] = [];

/**
 * 지금 듣는 원본의 들을 곳(원본 좌표). 이 작품 모든 구간의 노트에서 같은 원본(`sourceId`)의 것을 모은다.
 * 원본 파일로 들을 때만 구간 목록을 부른다(클립이면 요청도 하지 않는다). 구간 연주는 비교 화면과 같은 캐시를 쓴다
 */
export function useGuideMoments(): readonly FileMoment[] {
  const current = useComparePlayer((state) => state.current);
  const isFile = useComparePlayer((state) => state.source?.kind === 'file');
  const sectors = usePieceComparisonSectors(isFile ? current?.pieceId : undefined);
  const sectorIds = React.useMemo(
    () => (isFile ? (sectors.data ?? []).map((sector) => sector.id) : []),
    [isFile, sectors.data]
  );
  const results = useAllSectorPerformances(sectorIds);
  const sourceId = current?.sourceId;
  const performanceId = current?.performanceId;
  // 결과 배열은 그릴 때마다 새로 오니, 받은 데이터가 바뀔 때만 다시 모은다
  const key = results.map((result) => result.dataUpdatedAt).join(',');
  return React.useMemo(() => {
    if (!isFile || performanceId === undefined) return NONE;
    const notes = results.flatMap((result) =>
      (result.data ?? [])
        .filter((performance) =>
          sourceId !== undefined
            ? performance.sourceId === sourceId
            : performance.id === performanceId
        )
        .map((performance) => performance.note?.fileMoments ?? [])
    );
    return notes.length > 0 ? mergeFileMoments(notes) : NONE;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 받은 데이터는 key 로 본다
  }, [isFile, performanceId, sourceId, key]);
}

export interface ActiveGuide {
  performanceId: number;
  moment: FileMoment;
}

/** 지금 들을 곳(지점 1초 전부터 다음 지점 직전까지, 길어야 12초). 원본 파일로 들을 때만 */
export function useActiveGuide(): ActiveGuide | null {
  const moments = useGuideMoments();
  const performanceId = useComparePlayer((state) => state.current?.performanceId ?? null);
  const atMs = useComparePlayer((state) =>
    state.source?.kind === 'file' && moments.length > 0
      ? (activeMoment(moments, state.sourceSec * 1000)?.atMs ?? null)
      : null
  );
  return React.useMemo(() => {
    if (atMs === null || performanceId === null) return null;
    const moment = moments.find((item) => item.atMs === atMs);
    return moment ? { performanceId, moment } : null;
  }, [atMs, moments, performanceId]);
}

/** 이 연주 노트의 들을 곳 가운데 지금 켜진 것(띠 기준 ms). 이 연주를 듣고 있지 않으면 null */
export function useActiveNoteOffset(
  performance: { id: number; startMs: number } | null | undefined
): number | null {
  const active = useActiveGuide();
  if (!active || !performance || active.performanceId !== performance.id) return null;
  return active.moment.atMs - performance.startMs;
}
