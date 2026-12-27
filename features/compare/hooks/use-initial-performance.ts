import type { OpenedPerformance } from '@/features/compare/lib/staged-performance';
import { primaryCredit } from '@/lib/data/comparison';
import { runRouteTransition } from '@/lib/navigation/view-transition';
import { comparePlayer, useComparePlayer } from '@/lib/player/compare-player-store';
import { isPlayablePerformance } from '@/lib/player/compare-track';
import type { ComparisonPerformance } from '@/types/models';
import { useNavigation } from 'expo-router';
import * as React from 'react';

/**
 * 이 화면의 주소 값을 걷는 길. 목록을 이미 받아 뒀으면 화면이 붙자마자 걷는데, 그때 `router.setParams` 는 아직
 * 앞 화면에 적용되어 주소에 남는다
 */
interface AddressParams {
  setParams: (params: { performanceId: undefined; autoplay: undefined }) => void;
}

/**
 * 주소의 `performanceId`(레퍼토리에서 담은 연주, 연주자 화면의 카드, 앨범 창의 구간 칩을 눌러 왔을 때)를 한 번 연다.
 * 앨범 창 칩은 `autoplay` 로 그 구간 처음부터 튼다. 나머지는 재생 바가 비어 있을 때만 골라 두고, 듣거나 멈춰 둔
 * 곡이 있으면 건드리지 않는다(고르면 그 곡과 대기열이 사라진다).
 * 연주 목록이 오면 열고 주소에서 걷어, 화면에 돌아와도 다시 열지 않는다.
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
  select: (performance: ComparisonPerformance) => void
): OpenedPerformance | null {
  const navigation = useNavigation<AddressParams>();
  const [opened, setOpened] = React.useState<(OpenedPerformance & { pieceId: number }) | null>(
    null
  );
  // 여는 순간 듣던(멈춰 둔 것도) 연주
  const heardAtOpen = React.useRef<number | null>(null);
  const latest = React.useRef({ select, autoplay });
  latest.current = { select, autoplay };
  React.useEffect(() => {
    if (!performanceId || !performances) return;
    const target = performances.find((performance) => performance.id === performanceId);
    if (target && isPlayablePerformance(target)) {
      heardAtOpen.current = comparePlayer.getState().current?.performanceId ?? null;
      setOpened({
        id: target.id,
        artistId: primaryCredit(target)?.artistId ?? null,
        pieceId: target.pieceId,
      });
      if (latest.current.autoplay || heardAtOpen.current === null) latest.current.select(target);
    }
    runRouteTransition(() =>
      navigation.setParams({ performanceId: undefined, autoplay: undefined })
    );
  }, [performanceId, performances, navigation]);

  const heardHere = useComparePlayer((state) =>
    state.current?.pieceId === pieceId ? state.current.performanceId : null
  );
  React.useEffect(() => {
    if (!opened) return;
    if (opened.pieceId !== pieceId) setOpened(null);
    // 연 연주를 한 번 틀었으면, 여는 순간 듣던 연주로 돌아가는 것도 새로 튼 것이다
    else if (heardHere === opened.id) heardAtOpen.current = null;
    else if (heardHere !== null && heardHere !== heardAtOpen.current) setOpened(null);
  }, [opened, pieceId, heardHere]);
  return opened?.pieceId === pieceId ? opened : null;
}
