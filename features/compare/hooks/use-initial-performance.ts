import type { ComparisonPerformance } from '@/types/models';
import { comparePlayer } from '@/lib/player/compare-player-store';
import { isPlayablePerformance } from '@/lib/player/compare-track';
import * as React from 'react';

/**
 * 주소의 `performanceId`(레퍼토리에서 담은 연주, 연주자 화면의 카드, 앨범 창의 구간 칩을 눌러 왔을 때)를 한 번 고른다.
 * 앨범 창 칩은 `autoplay` 로 그 구간 처음부터 틀고, 나머지는 고르기만 한다. 고르기만 할 때는 듣고 있는
 * 다른 곡을 끊지 않는다(고르면 지금 곡이 바뀌어 소리가 멈춘다).
 * 연주 목록이 오면 고르고 `onDone` 으로 주소에서 걷어, 화면에 돌아와도 다시 고르지 않는다.
 * 그 구간에 그 연주가 없으면(그새 내려갔으면) 고르지 않고 걷기만 한다.
 *
 * 그렇게 연 연주의 id 를 돌려준다. 듣던 곡 때문에 고르지 못했어도 화면이 이 연주를 먼저 내세우는 데 쓴다
 */
export function useInitialPerformance(
  performanceId: number | undefined,
  /** 다 받은 이 구간 연주. 아직이면 undefined */
  performances: readonly ComparisonPerformance[] | undefined,
  autoplay: boolean,
  select: (performance: ComparisonPerformance) => void,
  onDone: () => void
): number | null {
  const [openedId, setOpenedId] = React.useState<number | null>(null);
  const latest = React.useRef({ select, onDone, autoplay });
  latest.current = { select, onDone, autoplay };
  React.useEffect(() => {
    if (!performanceId || !performances) return;
    const target = performances.find((performance) => performance.id === performanceId);
    if (target && isPlayablePerformance(target)) {
      setOpenedId(target.id);
      if (latest.current.autoplay || !isListeningElsewhere(target.id))
        latest.current.select(target);
    }
    latest.current.onDone();
  }, [performanceId, performances]);
  return openedId;
}

/** 다른 연주를 듣고 있거나 막 트는 중인지 */
function isListeningElsewhere(performanceId: number): boolean {
  const { current, playing, playIntent } = comparePlayer.getState();
  return (
    current !== null &&
    current.performanceId !== performanceId &&
    (playing || playIntent === current.performanceId)
  );
}
