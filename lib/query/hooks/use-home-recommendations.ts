import {
  RECENT_PIECES_QUERY_KEY,
  type RecentPiece,
  useRecentPieces,
} from '@/hooks/use-recent-pieces';
import { type GuestSignals, TasteAPI } from '@/lib/api/taste';
import { TASTE_QUERY_KEYS, useTaste } from '@/hooks/use-taste';
import {
  getPinnedRecent,
  pinRecent,
  recentSignalIds,
  subscribePinnedRecent,
} from '@/lib/data/home-recommendation-recent';
import { keepPreviousData, type QueryClient, useQuery } from '@tanstack/react-query';
import * as React from 'react';

/**
 * 홈 추천. 로그인하면 서버가 저장된 취향·담아 둔 것·들은 기록으로 고르고,
 * 아니면 이 기기에 둔 답과 최근 본 작품을 실어 보내 계산만 받는다.
 * 취향을 아직 못 읽었으면(가입 직후 등) 부르지 않고, 홈은 예전 방식으로 보여 준다.
 *
 * 선반은 처음 뜬 것을 그대로 둔다. 최근 본 작품은 처음 정한 목록만 싣고(home-recommendation-recent),
 * 받은 추천은 저절로 다시 받지 않는다. 당겨서 새로고침(refreshHomeRecommendations)·취향 답 바꾸기·
 * 관심 없음·앱을 다시 켤 때만 바뀐다.
 */
export function useHomeRecommendations() {
  const taste = useTaste();
  const recentQuery = useRecentPieces();
  const liveRecent = React.useMemo(
    () => recentSignalIds(recentQuery.data, Date.now()),
    [recentQuery.data]
  );
  const pinned = React.useSyncExternalStore(
    subscribePinnedRecent,
    getPinnedRecent,
    getPinnedRecent
  );
  // 최근 본 작품을 다 읽은 뒤에 한 번 정한다. 읽기 전에 정하면 빈 목록이 굳는다
  const recentReady = pinned !== null || !recentQuery.isPending;
  React.useEffect(() => {
    if (pinned === null && !recentQuery.isPending) pinRecent(liveRecent);
  }, [liveRecent, pinned, recentQuery.isPending]);
  const recentPieceIds = pinned ?? liveRecent;

  const guestSignals = React.useMemo<GuestSignals>(
    () => ({
      answers: taste.guest.answers,
      favoriteComposerIds: taste.guest.favoriteComposerIds,
      favoriteArtistIds: taste.guest.favoriteArtistIds,
      recentPieceIds: [...recentPieceIds],
      notInterestedPieceIds: taste.guest.notInterestedPieceIds,
    }),
    [recentPieceIds, taste.guest]
  );

  const mine = useQuery({
    queryKey: TASTE_QUERY_KEYS.myRecommendations,
    queryFn: TasteAPI.getMyHome,
    enabled: taste.ready && taste.signedIn,
    staleTime: Infinity,
  });
  const guest = useQuery({
    queryKey: [...TASTE_QUERY_KEYS.guestRecommendations, guestSignals],
    queryFn: () => TasteAPI.getGuestHome(guestSignals),
    enabled: taste.ready && !taste.signedIn && recentReady,
    staleTime: Infinity,
    // 답을 바꾸는 동안 이전 추천을 그대로 둬서 홈이 깜빡이지 않게 한다
    placeholderData: keepPreviousData,
  });
  return taste.signedIn ? mine : guest;
}

/**
 * 당겨서 새로고침. 최근 본 작품을 지금 목록으로 다시 정하고 추천을 다시 받는다.
 * 목록이 바뀌면 키가 바뀌어 새로 받으니, 같은 목록일 때만 지금 키를 다시 받는다.
 */
export function refreshHomeRecommendations(queryClient: QueryClient): Promise<void> {
  const next = recentSignalIds(
    queryClient.getQueryData<RecentPiece[]>(RECENT_PIECES_QUERY_KEY),
    Date.now()
  );
  const refetches = [
    queryClient.refetchQueries({ queryKey: TASTE_QUERY_KEYS.myRecommendations, type: 'active' }),
  ];
  if (!pinRecent(next)) {
    refetches.push(
      queryClient.refetchQueries({
        queryKey: TASTE_QUERY_KEYS.guestRecommendations,
        type: 'active',
      })
    );
  }
  return Promise.all(refetches).then(() => undefined);
}
