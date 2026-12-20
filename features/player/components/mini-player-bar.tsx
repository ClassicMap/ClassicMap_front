import { ContinueButton } from '@/features/player/components/continue-button';
import { LoadingMark } from '@/features/player/components/loading-mark';
import { MiniVideoTarget } from '@/features/player/components/mini-video-target';
import { useLoadingShown } from '@/features/player/hooks/use-loading-shown';
import {
  compareHrefFor,
  usePlayerBarVisible,
} from '@/features/player/components/player-bar-helpers';
import { NowPlayingSheet } from '@/features/player/components/now-playing-sheet';
import { useSongNav } from '@/features/player/components/song-nav';
import { PlayGlyph } from '@/components/shared/icons';
import { PieceArt } from '@/features/piece/components/piece-art';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useAppTabBarFrame } from '@/hooks/use-app-window';
import { LAYER } from '@/lib/design/layers';
import { useShownSectorName } from '@/features/player/hooks/use-movement-view';
import { relocalize, t, useLocale } from '@/lib/i18n';
import { shell } from '@/lib/layout/shell-state';
import { cn } from '@/lib/utils';
import {
  comparePlayer,
  type ComparePlayerTrack,
  useComparePlayer,
} from '@/lib/player/compare-player-store';
import { useNativeVideoMode } from '@/lib/player/native-video-mode';
import { usePieceAlbumLinks } from '@/lib/query/hooks/use-album-links';
import { useSegments } from 'expo-router';
import { PauseIcon, SkipForwardIcon } from 'lucide-react-native';
import * as React from 'react';
import { Animated, Image, PanResponder, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { go } from '@/lib/navigation/go';

/** 미니 플레이어를 이만큼(px) 밀면 이전·다음 곡으로 넘어간다 */
const SWIPE_DISTANCE = 56;

/**
 * 모바일(좁은 웹·네이티브) 미니 플레이어. 비교 화면 밖에서 듣고 있을 때 탭바 바로 위에 뜬다.
 * 누르면 화면 전체 재생 창(NowPlayingSheet)이 열린다. 그 창의 표지를 누르면 비교 화면으로 돌아가 같은 자리에서 이어진다.
 * 왼쪽 작은 자리에 재생 중인 영상이 그대로 옮겨 와 뜬다 (웹은 셸 영상, 네이티브는 루트 플레이어).
 * ⏭는 재생 목록의 다음 곡, 왼쪽으로 밀면 다음 곡·오른쪽으로 밀면 이전 곡이다.
 */
export function MiniPlayerBar() {
  const { locale } = useLocale();
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const tabBar = useAppTabBarFrame();
  const stored = useComparePlayer((state) => state.current);
  // 저장해 둔 곡 이름을 지금 언어로(언어를 바꿔도 재생 중인 곡이 그대로 보이게)
  const current = React.useMemo(() => (stored ? relocalize(stored) : stored), [stored, locale]);
  // 원본 파일로 다른 악장을 들으면 지금 악장 이름(재생바와 같다)
  const sectorName = useShownSectorName(current);
  const playing = useComparePlayer((state) => state.playing);
  const restored = useComparePlayer((state) => state.restored);
  const progress = useComparePlayer((state) => state.progress);
  const hasMedia = useComparePlayer((state) => state.mediaAttached);
  // 원본 파일을 1초 넘게 기다리면 재생 단추 자리에 도는 표시(눌러 멈출 수는 있다)
  const loading = useLoadingShown();
  const nav = useSongNav();
  // 밀기: 글자 줄만 손가락을 따라 움직인다(네이티브 영상은 루트에서 자리 좌표로 그려서 같이 움직이지 않는다)
  const dragX = React.useRef(new Animated.Value(0)).current;
  const swipe = React.useMemo(() => {
    const settle = () =>
      Animated.spring(dragX, { toValue: 0, useNativeDriver: Platform.OS !== 'web' }).start();
    return PanResponder.create({
      // 옆으로 뚜렷하게 움직일 때만 가져간다. 그냥 누르면 아래 누르기(비교 화면으로)가 받는다
      onMoveShouldSetPanResponderCapture: (_event, gesture) =>
        Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
      onPanResponderMove: (_event, gesture) => dragX.setValue(gesture.dx),
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dx <= -SWIPE_DISTANCE) comparePlayer.next();
        else if (gesture.dx >= SWIPE_DISTANCE) comparePlayer.previousSong();
        settle();
      },
      onPanResponderTerminate: settle,
    });
  }, [dragX]);

  // 영상이 비교 화면 자리에 떠 있지 않으면 띄운다 (다른 화면이거나, 비교 화면이 다른 작품을 보고 있을 때)
  // 누르면 화면 전체 재생 창이 열리고, 대기열은 그 창 안에서 시트로 연다(데스크톱은 오른쪽 패널)
  const [expanded, setExpanded] = React.useState(false);
  const visible = usePlayerBarVisible();
  // 미니 플레이어가 사라지면(플레이어를 닫거나 넓은 창으로 바뀌면) 열어 둔 창·시트도 닫는다
  React.useEffect(() => {
    if (visible) return;
    setExpanded(false);
    shell.setQueueSheetOpen(false);
  }, [visible]);
  React.useEffect(() => () => shell.setQueueSheetOpen(false), []);
  if (!current || !visible) return null;

  const inTabs = segments[0] === '(tabs)';
  // 탭 화면이면 탭바를 비켜 앉는다(아래 탭바면 그 위, 가로 폰의 왼쪽 레일이면 그 옆). 좌우 안전 영역도 비킨다
  const bottom = (inTabs && !tabBar.rail ? tabBar.bottom : insets.bottom) + 8;
  const left = (inTabs && tabBar.rail ? tabBar.left : insets.left) + 8;
  const right = insets.right + 8;
  const ratio = progress.duration > 0 ? Math.min(1, progress.current / progress.duration) : 0;
  const goToCompare = () => go(compareHrefFor(current), { web: 'navigate' });
  // 네이티브에서 비교 화면이 사라져 미디어가 없으면 누르면 비교 화면으로 가서 이어 듣는다
  const canToggle = Platform.OS === 'web' || hasMedia;

  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left, right, bottom, zIndex: LAYER.floating }}>
      {/* 하이라이트만 듣는 곡의 띠 끝이 다가오면 미니 플레이어 위 오른쪽에 띄운다(아래에 붙은 칸이라 위로 자란다) */}
      <ContinueButton className="mb-2 mr-1 self-end shadow-lg shadow-black/30" />
      <View className="overflow-hidden rounded-[14px] border border-border bg-surface-2 shadow-lg shadow-black/30">
        <View className="h-[68px] flex-row items-center gap-1 pl-2 pr-1">
          {/* 밀기는 감싼 칸이 받는다. Pressable 은 자기 누르기 신호로 넘겨받은 손잡이를 덮어쓴다 */}
          <View {...swipe.panHandlers} style={{ flex: 1, minWidth: 0, alignSelf: 'stretch' }}>
            <Pressable
              onPress={() => setExpanded(true)}
              accessibilityRole="button"
              accessibilityLabel={t('{title} 재생 화면 열기', { title: current.pieceTitle })}
              accessibilityHint={t('옆으로 밀면 이전·다음 곡으로 넘어가요')}
              className="min-w-0 flex-1 flex-row items-center gap-3">
              <MiniArt track={current} />
              <Animated.View style={{ flex: 1, minWidth: 0, transform: [{ translateX: dragX }] }}>
                <Text numberOfLines={1} className="text-body font-semibold text-foreground">
                  {current.pieceTitle}
                </Text>
                <Text numberOfLines={1} className="mt-0.5 text-label text-foreground-muted">
                  {restored
                    ? t('이어 듣기 · {artist} · {sector}', {
                        artist: current.artistName,
                        sector: sectorName,
                      })
                    : `${current.artistName} · ${sectorName}`}
                </Text>
              </Animated.View>
            </Pressable>
          </View>
          <Pressable
            onPress={() => {
              if (!canToggle || !comparePlayer.togglePlay()) goToCompare();
            }}
            accessibilityRole="button"
            accessibilityLabel={playing ? t('일시정지') : restored ? t('이어 듣기') : t('재생')}
            className="size-[52px] items-center justify-center rounded-full">
            {loading ? (
              <LoadingMark />
            ) : playing ? (
              <Icon as={PauseIcon} size={24} className="fill-foreground text-foreground" />
            ) : (
              <PlayGlyph size={22} className="text-foreground" />
            )}
          </Pressable>
          <Pressable
            onPress={() => comparePlayer.next()}
            disabled={!nav.hasNext}
            accessibilityRole="button"
            accessibilityLabel={nav.nextLabel}
            className={cn(
              'size-[52px] items-center justify-center rounded-full',
              !nav.hasNext && 'opacity-30'
            )}>
            <Icon as={SkipForwardIcon} size={30} className="fill-foreground text-foreground" />
          </Pressable>
        </View>
        <View className="h-[3px] bg-border-strong">
          <View className="h-full bg-foreground" style={{ width: `${ratio * 100}%` }} />
        </View>
      </View>
      <NowPlayingSheet
        open={expanded}
        onOpenChange={setExpanded}
        track={current}
        sectorName={sectorName}
        onGoToCompare={goToCompare}
      />
    </View>
  );
}

const MINI_ART = 48;

/**
 * 미니 바 왼쪽 그림. 재생 중인 영상은 늘 이 자리(MiniVideoTarget)로 옮겨 온다.
 * - 자체 호스팅(클립·원본 파일): 영상 자리는 그대로 두고 그 위를 음반 표지로 덮는다. 표지가 없으면 영상 썸네일.
 *   자리를 지우거나 옮기지 않으니 재생·백그라운드 재생·잠금 화면은 그대로다(앱은 보이는 자리가 없으면 멈춘다)
 * - 앱의 YouTube 방식: 임베드를 가리면 안 되므로 작은 영상을 그대로 보인다
 */
function MiniArt({ track }: { track: ComparePlayerTrack }) {
  useLocale();
  const mode = useNativeVideoMode();
  const albums = usePieceAlbumLinks(track.pieceId);
  const coverUrl = albums.get(track.performanceId)?.coverUrl ?? null;
  const youtube = Platform.OS !== 'web' && mode === 'youtube';
  const cover = coverUrl ? (
    <Image
      source={{ uri: coverUrl }}
      resizeMode="cover"
      accessibilityIgnoresInvertColors
      style={{ width: MINI_ART, height: MINI_ART, borderRadius: 8 }}
    />
  ) : (
    <PieceArt
      coverVideoId={track.videoId}
      fallbackImage={track.artistImageUrl}
      fallbackName={track.artistName}
      size={MINI_ART}
      radius={8}
    />
  );
  // 앱에서 영상이 없는 연주는 옮겨 올 영상이 없다
  if (!track.videoId && Platform.OS !== 'web') return cover;
  return (
    <View style={{ width: MINI_ART, height: MINI_ART }}>
      <MiniVideoTarget width={MINI_ART} height={MINI_ART} className="rounded-lg" />
      {youtube ? null : (
        <View pointerEvents="none" className="absolute inset-0 z-raised">
          {cover}
        </View>
      )}
    </View>
  );
}
