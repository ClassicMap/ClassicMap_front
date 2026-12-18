import type { ComparisonPerformance } from '@/types/models';
import { isPlayablePerformance } from '@/lib/player/compare-track';
import * as React from 'react';

/**
 * 주소의 `performanceId`(레퍼토리에서 담은 연주, 앨범 창의 구간 칩을 눌러 왔을 때)를 한 번 고른다.
 * 틀지는 `select` 가 정한다(레퍼토리는 고르기만, 앨범 창 칩은 `autoplay` 로 그 구간 처음부터 튼다).
 * 연주 목록이 오면 고르고 `onDone` 으로 주소에서 걷어, 화면에 돌아와도 다시 고르지 않는다.
 * 그 구간에 그 연주가 없으면(그새 내려갔으면) 고르지 않고 걷기만 한다
 */
export function useInitialPerformance(
  performanceId: number | undefined,
  /** 다 받은 이 구간 연주. 아직이면 undefined */
  performances: readonly ComparisonPerformance[] | undefined,
  select: (performance: ComparisonPerformance) => void,
  onDone: () => void
) {
  const latest = React.useRef({ select, onDone });
  latest.current = { select, onDone };
  React.useEffect(() => {
    if (!performanceId || !performances) return;
    const target = performances.find((performance) => performance.id === performanceId);
    if (target && isPlayablePerformance(target)) latest.current.select(target);
    latest.current.onDone();
  }, [performanceId, performances]);
}
