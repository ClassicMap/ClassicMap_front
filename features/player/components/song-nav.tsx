import { t, useLocale } from '@/lib/i18n';
import { comparePlayer, useComparePlayer } from '@/lib/player/compare-player-store';
import * as React from 'react';

/**
 * 재생 바의 이전·다음 곡. 어느 화면의 재생 바든 같은 뜻이다(대기열을 따라 곡을 넘긴다).
 * 이전·다음이 같은 작품의 다른 구간이면 이름만 「구간」으로 부른다
 */
export function useSongNav() {
  useLocale();
  const hasNext = useComparePlayer(() => comparePlayer.hasNext());
  const nextSection = useComparePlayer((state) => {
    const upcoming = comparePlayer.upcomingPieceId();
    if (upcoming === null) return state.playlist?.kind === 'compare';
    return upcoming === state.current?.pieceId;
  });
  const prevSection = useComparePlayer((state) => {
    const last = state.history[state.history.length - 1];
    if (!last) return state.playlist?.kind === 'compare';
    return last.track.pieceId === state.current?.pieceId;
  });
  return {
    hasNext,
    prevLabel: prevSection ? t('이전 구간') : t('이전 곡'),
    nextLabel: nextSection ? t('다음 구간') : t('다음 곡'),
  };
}

/**
 * 재생 바의 이전·다음 곡으로 이 작품의 다른 구간이 재생되면 비교 화면도 그 구간으로 따라간다.
 * 구간 칩을 눌러 다른 구간을 보는 건 그대로 둔다(재생은 바뀌지 않으니 따라가지 않는다)
 */
export function useFollowSongNav(
  pieceId: number,
  activeSectorId: number | undefined,
  onSelectSector: (sectorId: number) => void,
  enabled: boolean
) {
  const navigation = useComparePlayer((state) => state.navigation);
  const seen = React.useRef(navigation.seq);
  React.useEffect(() => {
    if (navigation.seq === seen.current) return;
    seen.current = navigation.seq;
    if (!enabled || navigation.pieceId !== pieceId || navigation.sectorId === activeSectorId)
      return;
    onSelectSector(navigation.sectorId);
  }, [navigation, pieceId, activeSectorId, onSelectSector, enabled]);
}
