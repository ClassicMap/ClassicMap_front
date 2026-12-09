import { type MovementRange, movementRange, sortedParts } from '@/lib/player/movement-view';
import type { PlayWindow, SecRange } from '@/lib/player/play-window';
import { comparePlayer, useComparePlayer } from '@/lib/player/compare-player-store';
import type { MediaPart } from '@/types/models';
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
