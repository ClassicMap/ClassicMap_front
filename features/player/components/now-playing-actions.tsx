import { compareHrefFor } from '@/features/player/components/player-bar-helpers';
import { MyPageAPI } from '@/lib/api/client';
import { t, useLocale } from '@/lib/i18n';
import { go } from '@/lib/navigation/go';
import { comparePlayer, useComparePlayer } from '@/lib/player/compare-player-store';
import { MY_PAGE_QUERY_KEYS, useMyFavorites } from '@/lib/query/hooks/use-my-page';
import {
  NOW_PLAYING_LINK_PATH,
  addNowPlayingActionListener,
  configureNowPlayingActions,
  consumePendingNowPlayingOpen,
  nowPlayingActionsAvailable,
} from '@/modules/now-playing-actions/src/now-playing-actions';
import { useAuth } from '@clerk/clerk-expo';
import { useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { useGlobalSearchParams, usePathname } from 'expo-router';
import * as React from 'react';

/**
 * 잠금 화면·알림의 재생 카드(안드로이드)에 붙이는 것
 * - 카드를 누르면 지금 곡의 비교 화면을 연다. 그 곡 비교 화면(1:1 포함)에 이미 있으면 그대로 둔다.
 * - 로그인했으면 하트 단추로 지금 곡을 레퍼토리에 담거나 뺀다.
 * iOS 는 하지 않는다. 카드 누름에 화면을 정하는 API 가 없고, 하트는 iOS 27 Now Playing 프레임워크의
 * feedback 명령이 후보지만 expo-video 의 지금 재생 정보 관리를 넘겨받아야 한다(modules/now-playing-actions).
 * 화면은 그리지 않는다. 루트(root-chrome)에 하나 둔다
 */
export function NowPlayingActions() {
  if (!nowPlayingActionsAvailable) return null;
  return <NowPlayingActionsBridge />;
}

function NowPlayingActionsBridge() {
  useLocale();
  const current = useComparePlayer((state) => state.current);
  const { isSignedIn } = useAuth();
  const signedIn = isSignedIn === true;
  const favorites = useMyFavorites(signedIn);
  const queryClient = useQueryClient();
  const pieceId = current?.pieceId ?? null;
  const serverSaved =
    signedIn && pieceId !== null
      ? (favorites.data?.pieces ?? []).some((item) => item.pieceId === pieceId)
      : false;
  // 누른 직후 서버 목록이 따라올 때까지 하트를 먼저 바꿔 둔다
  const [optimistic, setOptimistic] = React.useState<{ pieceId: number; saved: boolean } | null>(
    null
  );
  const saved = optimistic?.pieceId === pieceId ? optimistic.saved : serverSaved;
  const canSave = signedIn && pieceId !== null && favorites.data !== undefined;

  React.useEffect(() => {
    configureNowPlayingActions(
      Linking.createURL(NOW_PLAYING_LINK_PATH),
      canSave && pieceId !== null
        ? { saved, title: saved ? t('레퍼토리에서 빼기') : t('레퍼토리에 담기'), pieceId }
        : null
    );
  }, [canSave, saved, pieceId]);

  React.useEffect(() => () => configureNowPlayingActions(null, null), []);

  const savedRef = React.useRef(saved);
  const canSaveRef = React.useRef(canSave);
  React.useLayoutEffect(() => {
    savedRef.current = saved;
    canSaveRef.current = canSave;
  }, [saved, canSave]);

  React.useEffect(() => {
    const subscription = addNowPlayingActionListener((event) => {
      if (event.action !== 'save') return;
      // 단추가 가리키던 작품이 지금 곡일 때만 쓴다. 곡이 막 넘어갔거나 엉뚱한 id 가 오면 버린다
      const id = comparePlayer.getState().current?.pieceId;
      if (id === undefined || id !== event.pieceId || !canSaveRef.current) return;
      const next = !savedRef.current;
      setOptimistic({ pieceId: id, saved: next });
      const request = next ? MyPageAPI.addFavoritePiece(id) : MyPageAPI.deleteFavoritePiece(id);
      request
        // 서버 목록을 다시 받은 뒤 임시 표시를 걷는다
        .then(() => queryClient.invalidateQueries({ queryKey: MY_PAGE_QUERY_KEYS.favorites }))
        .then(() => setOptimistic(null))
        // 잠금 화면에서는 알림 창을 띄울 수 없다. 하트를 되돌려 실패를 알린다
        .catch(() => setOptimistic(null));
    });
    return () => subscription?.remove();
  }, [queryClient]);

  // 지금 열린 화면. 그 곡 비교 화면에 이미 있으면 카드를 눌러도 다시 쌓지 않는다
  const pathname = usePathname();
  const params = useGlobalSearchParams<{ pieceId?: string }>();
  const placeRef = React.useRef({ pathname, pieceId: params.pieceId });
  React.useLayoutEffect(() => {
    placeRef.current = { pathname, pieceId: params.pieceId };
  }, [pathname, params.pieceId]);

  React.useEffect(() => {
    // 카드 누름은 네이티브가 인텐트에서 받아 둔다. 앱이 떠 있으면 이벤트로, 액티비티를 새로 만들었으면
    // 여기 다시 붙을 때 가져간다. 어느 쪽이든 한 번만 연다
    const openIfPending = () => {
      if (!consumePendingNowPlayingOpen()) return;
      const track = comparePlayer.getState().current;
      if (!track) return;
      const place = placeRef.current;
      const onCompare = place.pathname === '/compare-step' || place.pathname === '/compare';
      if (onCompare && place.pieceId === String(track.pieceId)) return;
      go(compareHrefFor(track));
    };
    const subscription = addNowPlayingActionListener((event) => {
      if (event.action === 'open') openIfPending();
    });
    openIfPending();
    return () => subscription?.remove();
  }, []);

  return null;
}
