import type { OpenedPerformance } from '@/features/compare/lib/staged-performance';
import { primaryCredit } from '@/lib/data/comparison';
import { comparePlayer, useComparePlayer } from '@/lib/player/compare-player-store';
import { isPlayablePerformance } from '@/lib/player/compare-track';
import type { ComparisonPerformance } from '@/types/models';
import * as React from 'react';

/**
 * 주소의 `performanceId`(레퍼토리에서 담은 연주, 연주자 화면의 카드, 앨범 창의 구간 칩을 눌러 왔을 때)를 한 번 연다.
 * 앨범 창 칩은 `autoplay` 로 그 구간 처음부터 튼다. 나머지는 재생 바가 비어 있을 때만 골라 두고, 듣거나 멈춰 둔
 * 곡이 있으면 건드리지 않는다(고르면 그 곡과 대기열이 사라진다).
 * 연주 목록이 오면 열고 `onDone` 으로 주소에서 걷어, 화면에 돌아와도 다시 열지 않는다.
 * 그 구간에 그 연주가 없으면(그새 내려갔으면) 열지 않고 걷기만 한다.
 *
 * 그렇게 연 연주를 돌려준다. 고르지 않았어도 화면이 이 연주를 앞세우는 데 쓴다. 그 뒤로 이 작품의 다른 연주를
 * 틀거나 작품을 옮기면 잊는다
 */
export function useInitialPerformance(
  pieceId: number,
  performanceId: number | undefined,
  /** 다 받은 이 구간 연주. 아직이면 undefined */
  performances: readonly ComparisonPerformance[] | undefined,
  autoplay: boolean,
  select: (performance: ComparisonPerformance) => void,
  onDone: () => void
): OpenedPerformance | null {
  const [opened, setOpened] = React.useState<
    (OpenedPerformance & { pieceId: number; heardId: number | null }) | null
  >(null);
  const latest = React.useRef({ select, onDone, autoplay });
  latest.current = { select, onDone, autoplay };
  React.useEffect(() => {
    if (!performanceId || !performances) return;
    const target = performances.find((performance) => performance.id === performanceId);
    if (target && isPlayablePerformance(target)) {
      const heardId = comparePlayer.getState().current?.performanceId ?? null;
      setOpened({
        id: target.id,
        artistId: primaryCredit(target)?.artistId ?? null,
        pieceId: target.pieceId,
        heardId,
      });
      if (latest.current.autoplay || heardId === null) latest.current.select(target);
    }
    latest.current.onDone();
  }, [performanceId, performances]);

  // 이 작품에서 듣고 있는 연주. 여는 순간 듣던 것(heardId)과 연 연주가 아니면 그 뒤로 새로 튼 것이다
  const heardHere = useComparePlayer((state) =>
    state.current?.pieceId === pieceId ? state.current.performanceId : null
  );
  React.useEffect(() => {
    setOpened((now) => {
      if (!now) return now;
      const other = heardHere !== null && heardHere !== now.id && heardHere !== now.heardId;
      return other || now.pieceId !== pieceId ? null : now;
    });
  }, [pieceId, heardHere]);
  return opened?.pieceId === pieceId ? opened : null;
}
