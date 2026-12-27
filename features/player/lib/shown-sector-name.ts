/** 원본 좌표 ms 범위에 놓인 구간 띠와 그 이름 */
export interface NamedBand {
  startMs: number;
  endMs: number;
  name: string;
}

/**
 * 원본 파일로 듣는 동안 바·대기열에 적을 이름(재생 위치 기준).
 * 어느 구간 띠 안이면 그 구간 이름, 띠 밖이면 지금 악장 이름, 악장이 없는 곡이면 「전곡」. 다른 구간 띠를 아직
 * 모르면(받는 중) 고른 구간과 같은 악장이거나 악장이 없을 때 고른 구간 이름을 둔다
 */
export function shownSectorName({
  trackName,
  trackPartId,
  movement,
  sourceMs,
  bands,
  wholeName,
  bandsKnown,
}: {
  /** 고른(트랙의) 구간 이름 */
  trackName: string;
  trackPartId: number | null;
  /** 지금 악장 id·이름. 모르면 null */
  movement: { partId: number; name: string } | null;
  sourceMs: number;
  /** 트랙 자기 띠를 맨 앞에 둔다 */
  bands: readonly NamedBand[];
  /** 악장이 없는 곡을 띠 밖에서 부를 이름(「전곡」) */
  wholeName: string;
  /** 같은 원본의 다른 구간 띠까지 받았는지 */
  bandsKnown: boolean;
}): string {
  const inside = bands.find((band) => sourceMs >= band.startMs && sourceMs < band.endMs);
  if (inside) return inside.name;
  if (!movement || !movement.name) return bandsKnown ? wholeName : trackName;
  if (!bandsKnown && movement.partId === trackPartId) return trackName;
  return movement.name;
}
