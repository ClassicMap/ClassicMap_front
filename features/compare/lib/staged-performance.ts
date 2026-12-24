import { primaryCredit } from '@/lib/data/comparison';
import type { ComparisonPerformance } from '@/types/models';

/**
 * 고른 연주가 없을 때 크게 세울 연주(영화관 모드의 무대, 폰의 맨 위 그림, 오선의 기준).
 * 눌러서 온 연주, 이 작품에서 듣고 있는 연주자의 연주, 첫 연주 차례로 찾는다.
 * 듣는 중에 구간을 바꿔도 무대가 다른 연주자로 넘어가지 않는다
 */
export function stagedPerformance(
  playable: readonly ComparisonPerformance[],
  openedId: number | null,
  /** 이 작품에서 듣고 있는 연주자. 다른 작품을 듣고 있거나 듣는 곡이 없으면 null */
  listeningArtistId: number | null
): ComparisonPerformance | undefined {
  return (
    playable.find((performance) => performance.id === openedId) ??
    playable.find((performance) => primaryCredit(performance)?.artistId === listeningArtistId) ??
    playable[0]
  );
}
