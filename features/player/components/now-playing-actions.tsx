import { compareHrefFor } from '@/features/player/components/player-bar-helpers';
import { type FavoriteGroups, type FavoritePieceItem, MyPageAPI } from '@/lib/api/client';
import {
  applyPieceSaved,
  enqueuePieceSave,
  flushPendingPieceSaves,
  pendingPieceSavesFor,
} from '@/lib/data/pending-piece-saves';
import { t, useLocale } from '@/lib/i18n';
import { go } from '@/lib/navigation/go';
import {
  type ComparePlayerTrack,
  comparePlayer,
  useComparePlayer,
} from '@/lib/player/compare-player-store';
import { COMPOSER_QUERY_KEYS } from '@/lib/query/hooks/use-composers';
import { MY_PAGE_QUERY_KEYS, useMyFavorites } from '@/lib/query/hooks/use-my-page';
import {
  NOW_PLAYING_LINK_PATH,
  type NowPlayingSaveButton,
  addNowPlayingActionListener,
  configureNowPlayingActions,
  consumePendingNowPlayingOpen,
  nowPlayingActionsAvailable,
} from '@/modules/now-playing-actions/src/now-playing-actions';
import { useAuth } from '@clerk/clerk-expo';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { useGlobalSearchParams, usePathname } from 'expo-router';
import * as React from 'react';
import { AppState } from 'react-native';
import type { Composer } from '@/types/models';

/**
 * 잠금 화면·알림의 재생 카드(안드로이드)에 붙이는 것
 * - 카드를 누르면 지금 곡의 비교 화면을 연다. 그 곡 비교 화면(1:1 포함)에 이미 있으면 그대로 둔다.
 * - 로그인했으면 하트 단추로 지금 곡을 레퍼토리에 담거나 뺀다.
 * iOS 는 하지 않는다. 카드 누름에 화면을 정하는 API 가 없고, 하트는 iOS 27 Now Playing 프레임워크의
 * feedback 명령이 후보지만 expo-video 의 지금 재생 정보 관리를 넘겨받아야 한다(modules/now-playing-actions).
 * 화면은 그리지 않는다. 루트(root-chrome)에 하나 둔다
 */
const EMPTY_PENDING: ReadonlyMap<number, boolean> = new Map();

function linkUrl(): string {
  return Linking.createURL(NOW_PLAYING_LINK_PATH);
}

function saveButton(saved: boolean, pieceId: number): NowPlayingSaveButton {
  return { saved, title: saved ? t('레퍼토리에서 빼기') : t('레퍼토리에 담기'), pieceId };
}

function sendPieceSave(pieceId: number, saved: boolean): Promise<void> {
  return saved ? MyPageAPI.addFavoritePiece(pieceId) : MyPageAPI.deleteFavoritePiece(pieceId);
}

/** 서버 목록을 다시 받기 전까지 레퍼토리 줄에 그릴 것. 작곡가는 캐시에 있는 만큼만 */
function favoriteItemFor(queryClient: QueryClient, track: ComparePlayerTrack): FavoritePieceItem {
  const composer = queryClient.getQueryData<Composer>(COMPOSER_QUERY_KEYS.detail(track.composerId));
  return {
    pieceId: track.pieceId,
    title: track.pieceTitle,
    composerId: track.composerId,
    composerName: composer?.name ?? '',
    composerAvatarUrl: composer?.avatarUrl ?? null,
    createdAt: new Date().toISOString(),
  };
}

export function NowPlayingActions() {
  if (!nowPlayingActionsAvailable) return null;
  return <NowPlayingActionsBridge />;
}

function NowPlayingActionsBridge() {
  useLocale();
  const current = useComparePlayer((state) => state.current);
  const { isSignedIn, userId } = useAuth();
  const signedIn = isSignedIn === true && typeof userId === 'string';
  const favorites = useMyFavorites(signedIn);
  const queryClient = useQueryClient();
  const pieceId = current?.pieceId ?? null;
  const serverSaved =
    signedIn && pieceId !== null
      ? (favorites.data?.pieces ?? []).some((item) => item.pieceId === pieceId)
      : false;
  // 눌렀지만 서버에 아직 반영하지 못한 하트(lib/data/pending-piece-saves). 서버 목록보다 앞선다
  // 누구 것인지 함께 둬서 로그아웃·계정이 바뀌면 바로 비어 보인다
  const [pendingState, setPendingState] = React.useState<{
    user: string;
    saves: ReadonlyMap<number, boolean>;
  } | null>(null);
  const pending = signedIn && pendingState?.user === userId ? pendingState.saves : EMPTY_PENDING;
  const saved = pieceId !== null ? (pending.get(pieceId) ?? serverSaved) : false;
  const canSave = signedIn && pieceId !== null && favorites.data !== undefined;

  React.useEffect(() => {
    configureNowPlayingActions(
      linkUrl(),
      canSave && pieceId !== null ? saveButton(saved, pieceId) : null
    );
  }, [canSave, saved, pieceId]);

  React.useEffect(() => () => configureNowPlayingActions(null, null), []);

  const savedRef = React.useRef(saved);
  const canSaveRef = React.useRef(canSave);
  const userIdRef = React.useRef(signedIn ? userId : null);
  React.useLayoutEffect(() => {
    savedRef.current = saved;
    canSaveRef.current = canSave;
    userIdRef.current = signedIn ? userId : null;
  }, [saved, canSave, signedIn, userId]);

  // 남은 하트를 보낸다. 끝났거나 버린 것이 있으면 서버 목록을 다시 받는다
  const flush = React.useCallback(() => {
    const user = userIdRef.current;
    if (!user) return;
    void flushPendingPieceSaves(user, sendPieceSave).then(async ({ sent, dropped }) => {
      if (sent.length === 0 && dropped.length === 0) return;
      const left = await pendingPieceSavesFor(user);
      setPendingState({ user, saves: left });
      void queryClient.invalidateQueries({ queryKey: MY_PAGE_QUERY_KEYS.favorites });
    });
  }, [queryClient]);

  // 로그인한 사람이 정해지면(앱을 켰을 때 포함) 남은 하트를 읽어 그리고 보낸다
  React.useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    void pendingPieceSavesFor(userId).then((left) => {
      if (alive) setPendingState({ user: userId, saves: left });
    });
    flush();
    return () => {
      alive = false;
    };
  }, [signedIn, userId, flush]);

  // 앱이 앞으로 오면 남은 것을 다시 보낸다(뒤에서 멈췄던 요청 포함)
  React.useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') flush();
    });
    return () => subscription.remove();
  }, [flush]);

  React.useEffect(() => {
    const subscription = addNowPlayingActionListener((event) => {
      if (event.action !== 'save') return;
      // 단추가 가리키던 작품이 지금 곡일 때만 쓴다. 곡이 막 넘어갔거나 엉뚱한 id 가 오면 버린다
      const track = comparePlayer.getState().current;
      const user = userIdRef.current;
      if (!track || track.pieceId !== event.pieceId || !canSaveRef.current || !user) return;
      const id = track.pieceId;
      const next = !savedRef.current;
      // 뒤에서는 다시 그리기가 늦을 수 있어 단추 모양부터 바로 바꾼다
      savedRef.current = next;
      configureNowPlayingActions(linkUrl(), saveButton(next, id));
      setPendingState((prev) => ({
        user,
        saves: new Map(prev?.user === user ? prev.saves : EMPTY_PENDING).set(id, next),
      }));
      // 레퍼토리 탭·화면의 하트도 바로 바뀌게 캐시에 먼저 넣는다
      queryClient.setQueryData<FavoriteGroups>(MY_PAGE_QUERY_KEYS.favorites, (groups) =>
        applyPieceSaved(groups, id, next, () => favoriteItemFor(queryClient, track))
      );
      void enqueuePieceSave(user, id, next).then(flush);
    });
    return () => subscription?.remove();
  }, [queryClient, flush]);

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
