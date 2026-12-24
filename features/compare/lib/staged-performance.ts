import { primaryCredit } from '@/lib/data/comparison';
import type { ComparisonPerformance } from '@/types/models';

/** 연주자 화면의 카드나 레퍼토리에서 눌러 온 연주. 다른 구간으로 옮겨도 그 연주자를 앞세운다 */
export interface OpenedPerformance {
  id: number;
  artistId: number | null;
}

/**
 * 고른 연주가 없을 때 앞세울 연주(영화관 모드의 무대, 폰의 맨 위 그림, 오선의 기준).
 * 눌러서 온 연주, 그 연주자의 연주, 이 작품에서 듣고 있는 연주자의 연주 차례로 찾는다.
 * 듣는 중에 구간을 바꿔도 다른 연주자로 넘어가지 않는다. 앞세울 까닭이 있는 연주가 없으면 undefined 다
 */
export function stagedPerformance(
  playable: readonly ComparisonPerformance[],
  opened: OpenedPerformance | null,
  /** 이 작품에서 듣고 있는 연주자. 다른 작품을 듣고 있거나 듣는 곡이 없으면 null */
  listeningArtistId: number | null
): ComparisonPerformance | undefined {
  const by = (artistId: number | null | undefined) =>
    artistId
      ? playable.find((performance) => primaryCredit(performance)?.artistId === artistId)
      : undefined;
  return (
    playable.find((performance) => performance.id === opened?.id) ??
    by(opened?.artistId) ??
    by(listeningArtistId)
  );
}

/** ←→ 로 옮겨 갈 연주. 기준 연주의 옆으로 돌고, 기준이 없으면 → 는 첫 연주, ← 는 마지막 연주다 */
export function neighborPerformance(
  playable: readonly ComparisonPerformance[],
  fromId: number | null,
  direction: 1 | -1
): ComparisonPerformance | undefined {
  const index = playable.findIndex((performance) => performance.id === fromId);
  if (index < 0) return direction === 1 ? playable[0] : playable[playable.length - 1];
  return playable[(index + direction + playable.length) % playable.length];
}
