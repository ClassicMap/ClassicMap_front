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
  nowPlayingActionsAvailable,
} from '@/modules/now-playing-actions/src/now-playing-actions';
import { useAuth } from '@clerk/clerk-expo';
import { useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { useGlobalSearchParams, usePathname } from 'expo-router';
import * as React from 'react';

/** 앱이 꺼진 채(액티비티가 없을 때) 카드를 눌러 열렸으면 그 링크는 한 번만 받는다 */
let initialLinkHandled = false;

function isNowPlayingLink(url: string | null): boolean {
  if (!url) return false;
  return Linking.parse(url).path?.replace(/^\/+/, '') === NOW_PLAYING_LINK_PATH;
}

/**
 * 잠금 화면·알림의 재생 카드(안드로이드)에 붙이는 것
 * - 카드를 누르면 지금 곡의 비교 화면을 연다. 그 곡 비교 화면(1:1 포함)에 이미 있으면 그대로 둔다.
 * - 로그인했으면 하트 단추로 지금 곡을 레퍼토리에 담거나 뺀다.
 * iOS 는 카드에 링크·추가 단추를 붙일 공개 API 가 없어 아무것도 하지 않는다(modules/now-playing-actions).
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
      canSave ? { saved, title: saved ? t('레퍼토리에서 빼기') : t('레퍼토리에 담기') } : null
    );
  }, [canSave, saved]);

  React.useEffect(() => () => configureNowPlayingActions(null, null), []);

  const savedRef = React.useRef(saved);
  const canSaveRef = React.useRef(canSave);
  React.useLayoutEffect(() => {
    savedRef.current = saved;
    canSaveRef.current = canSave;
  }, [saved, canSave]);

  React.useEffect(() => {
    const subscription = addNowPlayingActionListener(({ action }) => {
      if (action !== 'save') return;
      const id = comparePlayer.getState().current?.pieceId;
      if (id === undefined || !canSaveRef.current) return;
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
    const open = (url: string | null) => {
      if (!isNowPlayingLink(url)) return;
      const track = comparePlayer.getState().current;
      if (!track) return;
      const place = placeRef.current;
      const onCompare = place.pathname === '/compare-step' || place.pathname === '/compare';
      if (onCompare && place.pieceId === String(track.pieceId)) return;
      go(compareHrefFor(track));
    };
    const subscription = Linking.addEventListener('url', ({ url }) => open(url));
    if (!initialLinkHandled) {
      initialLinkHandled = true;
      void Linking.getInitialURL().then(open);
    }
    return () => subscription.remove();
  }, []);

  return null;
}
