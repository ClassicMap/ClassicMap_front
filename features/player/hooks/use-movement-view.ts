import { type MovementRange, movementRange, sortedParts } from '@/lib/player/movement-view';
import type { PlayWindow, SecRange } from '@/lib/player/play-window';
import { comparePlayer, useComparePlayer } from '@/lib/player/compare-player-store';
import type { MediaPart } from '@/types/models';
import { movementName } from '@/features/player/lib/movement-name';
import { shownSectorName } from '@/features/player/lib/shown-sector-name';
import {
  useAllSectorPerformances,
  usePieceComparisonSectors,
} from '@/lib/query/hooks/use-comparison-performances';
import { useLocale } from '@/lib/i18n';
import * as React from 'react';

/** 원본 파일로 들을 때 재생 막대가 그리는 지금 악장. 클립(스위치를 끈 상태 포함)이면 null */
export interface MovementView {
  performanceId: number;
  pieceId: number;
  /** 지금 악장(막대 범위) */
  range: MovementRange;
  /** 원본 시각 순서의 악장들(칩) */
  parts: MediaPart[];
  /** 하이라이트 띠 */
  band: SecRange;
  window: PlayWindow;
  /** 지금 위치(원본 좌표 초) */
  sourceSec: number;
}

/**
 * 지금 트랙이 원본 파일로 나오면 악장 막대에 쓸 값. 스토어의 `progress`(재생 창 기준)는 그대로 두고
 * `sourceSec` 에서 따로 셈한다. 원본 파일이 아니면 null 이라 지금 화면이 그대로 남는다
 */
export function useMovementView(): MovementView | null {
  const current = useComparePlayer((state) => state.current);
  const source = useComparePlayer((state) => state.source);
  const sourceSec = useComparePlayer((state) => state.sourceSec);
  const media = current?.media ?? null;
  const parts = React.useMemo(() => (media ? sortedParts(media) : []), [media]);
  if (!current || !media || !source || source.kind !== 'file') return null;
  return {
    performanceId: current.performanceId,
    pieceId: current.pieceId,
    range: movementRange(media, sourceSec),
    parts,
    band: source.band,
    window: source.window,
    sourceSec,
  };
}

/** 악장 막대의 0~1 자리를 원본 좌표로 옮긴다 */
export function seekInMovement(range: SecRange, fraction: number) {
  comparePlayer.seekToSource(range.fromSec + fraction * (range.toSec - range.fromSec));
}

/**
 * 바·미니 플레이어·대기열 「지금 재생」에 적을 구간 이름. 원본 파일로 들을 때는 재생 위치를 따른다:
 * 어느 구간 띠 안이면 그 구간 이름, 띠 밖이면 지금 악장 이름(오선 시간 축·악장 칩·막대로 옮겼거나
 * 이어 들어 넘어갔다). 클립이면 고른 구간 이름 그대로
 */
export function useShownSectorName(
  track: {
    sectorName: string;
    sourceId?: number;
    pieceId: number;
    media?: { part: MediaPart | null } | null;
  } | null
): string {
  const { locale } = useLocale();
  const view = useMovementView();
  const isFile = view !== null;
  const sectors = usePieceComparisonSectors(isFile ? track?.pieceId : undefined);
  const lists = useAllSectorPerformances(
    isFile ? (sectors.data ?? []).map((sector) => sector.id) : []
  );
  if (!track) return '';
  if (!view) return track.sectorName;
  const own = {
    startMs: view.band.fromSec * 1000,
    endMs: view.band.toSec * 1000,
    name: track.sectorName,
  };
  const others = (sectors.data ?? []).flatMap((sector, index) => {
    const match = (lists[index]?.data ?? []).find(
      (performance) => track.sourceId !== undefined && performance.sourceId === track.sourceId
    );
    return match ? [{ startMs: match.startMs, endMs: match.endMs, name: sector.sectorName }] : [];
  });
  const part = view.range.part;
  return shownSectorName({
    trackName: track.sectorName,
    trackPartId: track.media?.part?.partId ?? null,
    movement: part ? { partId: part.partId, name: movementName(part, locale) } : null,
    sourceMs: view.sourceSec * 1000,
    bands: [own, ...others],
    bandsKnown: sectors.isSuccess && lists.every((list) => list.isSuccess),
  });
}
