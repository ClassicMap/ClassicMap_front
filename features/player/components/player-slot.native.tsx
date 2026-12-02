import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { shellVideo, useShellVideo } from '@/features/player/lib/shell-video';
import { useAppTabBarFrame } from '@/hooks/use-app-window';
import { t, useLocale } from '@/lib/i18n';
import { comparePlayer, useComparePlayer } from '@/lib/player/compare-player-store';
import {
  type NativeSurfaceTarget,
  registerNativeSurface,
  surfaceRects,
  useNativeSurface,
} from '@/lib/player/native-surface';
import { useNativeVideoMode } from '@/lib/player/native-video-mode';
import { cn } from '@/lib/utils';
import { HeaderHeightContext } from '@react-navigation/elements';
import {
  type EventArg,
  type NavigationProp,
  type ParamListBase,
  useIsFocused,
  useNavigation,
} from '@react-navigation/native';
import { useSegments } from 'expo-router';
import { VideoView } from 'expo-video';
import { MaximizeIcon, PlayIcon } from 'lucide-react-native';
import * as React from 'react';
import { Linking, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { measure, useAnimatedRef, useFrameCallback } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface PlayerSlotProps {
  performanceId: number;
  fit?: 'cover' | 'contain';
  radius?: number;
  controls?: boolean;
  className?: string;
}

/**
 * 루트의 비교 영상이 뜰 자리 (네이티브). 이번 실행의 방식(클립·YouTube)에 따라 그린다.
 * 웹 구현은 player-slot.tsx
 */
export function PlayerSlot(props: PlayerSlotProps) {
  useLocale();
  const mode = useNativeVideoMode();
  if (mode === 'clip') return <ClipSlot {...props} />;
  if (mode === 'youtube') return <YoutubeSlot {...props} />;
  return <View className={cn('absolute inset-0 bg-black', props.className)} />;
}

/** 이 화면이 가려진 뒤 자리를 거두기까지. 앞으로 쌓이는 화면이 덮는 동안 영상이 빈 칸으로 먼저 빠지지 않게 */
const BLUR_RELEASE_MS = 450;

/**
 * 클립 방식: 루트 플레이어로 이 자리 안에 영상 화면을 그린다. 영상이 이 화면의 일부라 스크롤·화면 전환과
 * 함께 움직이고, 영상 위에서도 스크롤이 된다(영상 화면은 누름을 받지 않는다).
 * 지금 고른 연주의 자리일 때만 영상을 받는다. 화면이 가려지면 잠시 뒤 자리를 거둬 미니 플레이어로 넘긴다.
 * `controls` 면 누르면 재생·일시정지, 오른쪽 아래에 전체 화면 단추를 둔다.
 */
function ClipSlot({
  performanceId,
  fit = 'cover',
  radius = 0,
  controls = false,
  className,
}: PlayerSlotProps) {
  useLocale();
  const isFocused = useIsFocused();
  const [visible, setVisible] = React.useState(isFocused);
  React.useEffect(() => {
    if (isFocused) {
      setVisible(true);
      return;
    }
    const timer = setTimeout(() => setVisible(false), BLUR_RELEASE_MS);
    return () => clearTimeout(timer);
  }, [isFocused]);

  const currentId = useComparePlayer((state) => state.current?.performanceId ?? null);
  const current = useComparePlayer((state) => state.current);
  const playing = useComparePlayer((state) => state.playing);
  const mine = visible && currentId === performanceId;
  const target = React.useMemo<NativeSurfaceTarget>(
    () => ({ kind: 'slot', bandTop: 0, bandBottom: 0, radius }),
    [radius]
  );
  React.useEffect(() => (mine ? registerNativeSurface(target) : undefined), [mine, target]);
  const active = useNativeSurface() === target;
  const player = useShellVideo((state) => state.player);
  const failed = useShellVideo((state) => state.failedId === performanceId);
  const view = React.useRef<VideoView>(null);
  // 전체 화면에서는 기본 조작부(닫기·위치·재생)를 쓴다. 평소에는 영상 위 우리 조작 층을 쓴다
  // 스토어에도 알린다: 전체 화면에서 곡이 끝나면 멈추지 않고 다음 곡으로 넘어간다(감상 중이라)
  const [fullscreen, setFullscreenState] = React.useState(false);
  const setFullscreen = React.useCallback((next: boolean) => {
    setFullscreenState(next);
    comparePlayer.reportFullscreen(next);
  }, []);
  // 전체 화면인 채 영상이 빠지면(다른 곡의 자리로 옮겨 감) 나온 것으로 친다
  React.useEffect(() => {
    if (!active && fullscreen) setFullscreen(false);
  }, [active, fullscreen, setFullscreen]);
  const fullscreenRef = React.useRef(fullscreen);
  fullscreenRef.current = fullscreen;
  React.useEffect(
    () => () => {
      if (fullscreenRef.current) comparePlayer.reportFullscreen(false);
    },
    []
  );

  const youtubeUrl =
    current?.performanceId === performanceId && current.videoId
      ? `https://www.youtube.com/watch?v=${current.videoId}&t=${Math.floor(current.startMs / 1000)}s`
      : null;

  return (
    <View
      pointerEvents="box-none"
      className={cn('absolute inset-0 overflow-hidden bg-black', className)}
      style={{ borderRadius: radius }}>
      {active && player ? (
        <VideoView
          ref={view}
          player={player}
          nativeControls={fullscreen}
          onFullscreenEnter={() => setFullscreen(true)}
          onFullscreenExit={() => setFullscreen(false)}
          contentFit={fit}
          // 안드로이드: 둥근 모서리·스크롤·화면 전환을 다른 화면처럼 따라가게 텍스처로 그린다
          surfaceType="textureView"
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {failed ? (
        <View className="absolute inset-0 items-center justify-center gap-3 bg-black/80 px-5">
          <Text className="text-center text-body-sm text-white">
            {t('영상을 불러오지 못했어요. 다시 시도하거나 YouTube 원본에서 들어 보세요.')}
          </Text>
          <View className="flex-row gap-2">
            <Pressable
              onPress={() => shellVideo.retry()}
              accessibilityRole="button"
              className="h-9 justify-center rounded-full bg-white px-4">
              <Text className="text-label font-semibold text-black">{t('다시 시도')}</Text>
            </Pressable>
            {youtubeUrl ? (
              <Pressable
                onPress={() => void Linking.openURL(youtubeUrl).catch(() => undefined)}
                accessibilityRole="link"
                className="h-9 justify-center rounded-full border border-white/50 px-4">
                <Text className="text-label font-semibold text-white">{t('YouTube 원본')}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : controls && active ? (
        <Pressable
          onPress={() => comparePlayer.togglePlay()}
          accessibilityRole="button"
          accessibilityLabel={playing ? t('일시정지') : t('재생')}
          className="absolute inset-0">
          {playing ? null : (
            <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
              <View className="size-14 items-center justify-center rounded-full bg-black/55">
                <Icon as={PlayIcon} size={24} className="ml-1 fill-white text-white" />
              </View>
            </View>
          )}
          <Pressable
            onPress={() => {
              setFullscreen(true);
              void view.current?.enterFullscreen().catch(() => setFullscreen(false));
            }}
            accessibilityRole="button"
            accessibilityLabel={t('전체 화면')}
            hitSlop={8}
            className="absolute bottom-2 right-2 size-9 items-center justify-center rounded-full bg-black/55">
            <Icon as={MaximizeIcon} size={16} className="text-white" />
          </Pressable>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * YouTube 방식(되돌리기용): 루트의 YouTube 가 뜰 자리. 자리는 까맣게 비워 두고, 화면 좌표를 매 프레임
 * UI 스레드에서 적는다. 스크롤해도 영상이 자리를 따라오고, 헤더·탭바 밖으로는 잘린다.
 * 이 화면이 가려지면(다른 탭·위에 쌓인 화면) 자리를 거둬 영상이 미니 플레이어로 옮겨 간다.
 */
function YoutubeSlot({ performanceId, radius = 0, className }: PlayerSlotProps) {
  useLocale();
  const ref = useAnimatedRef<View>();
  const isFocused = useIsFocused();
  const leaving = useLeavingTransition();
  // 밀어서 돌아가는 동안 화면은 옆으로 빠지는데 영상은 루트에서 제자리에 그려지므로, 빠지기 시작하면 자리를 거둔다
  const focused = isFocused && !leaving;
  const headerHeight = React.useContext(HeaderHeightContext) ?? 0;
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const tracker = useFrameCallback(() => {
    const frame = measure(ref);
    if (!frame) return;
    const previous = surfaceRects.slot.value;
    if (
      previous.x === frame.pageX &&
      previous.y === frame.pageY &&
      previous.width === frame.width &&
      previous.height === frame.height
    ) {
      return;
    }
    surfaceRects.slot.value = {
      x: frame.pageX,
      y: frame.pageY,
      width: frame.width,
      height: frame.height,
    };
  }, false);

  // 처음 배치되기 전에 재면 Reanimated가 경고를 낸다. 배치된 뒤부터 잰다
  const [laidOut, setLaidOut] = React.useState(false);

  React.useEffect(() => {
    tracker.setActive(focused && laidOut);
  }, [focused, laidOut, tracker]);

  // 탭 화면이면 탭바 위까지, 루트 스택 화면(앱의 비교 단계)이면 화면 아래 안전 영역 위까지 보인다
  const inTabs = useSegments()[0] === '(tabs)';
  const tabBar = useAppTabBarFrame();
  const bottomChrome = inTabs && !tabBar.rail ? tabBar.bottom : insets.bottom;

  React.useEffect(() => {
    if (!focused) return;
    return registerNativeSurface({
      kind: 'slot',
      bandTop: headerHeight,
      bandBottom: windowHeight - bottomChrome,
      radius,
    });
  }, [bottomChrome, focused, headerHeight, performanceId, radius, windowHeight]);

  return (
    <Animated.View
      ref={ref}
      collapsable={false}
      onLayout={() => setLaidOut(true)}
      className={cn('absolute inset-0 bg-black', className)}
    />
  );
}

type TransitionEvent = EventArg<'transitionStart', false, { closing?: boolean } | undefined>;

/**
 * 이 화면(또는 이 화면을 품은 탭 묶음)이 스택에서 빠지는 전환 중인지. 밀기가 시작되면 true,
 * 밀다 취소하면 false 로 돌아온다. 스택 밖이면 늘 false.
 * 스택 네비게이터의 전환만 본다. 하단 탭도 탭을 옮길 때 같은 이름(`transitionStart`)을 내는데
 * `data` 없이 보내서, 읽으면 화면이 오류로 멈췄다
 */
function useLeavingTransition(): boolean {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const [leaving, setLeaving] = React.useState(false);
  React.useEffect(() => {
    const unsubscribes: (() => void)[] = [];
    let current: NavigationProp<ParamListBase> | undefined = navigation;
    while (current) {
      if (current.getState()?.type === 'stack') {
        const target = current as unknown as {
          addListener: (type: string, callback: (event: TransitionEvent) => void) => () => void;
        };
        unsubscribes.push(
          target.addListener('transitionStart', (event) =>
            setLeaving(event.data?.closing === true)
          ),
          target.addListener('transitionEnd', (event) => {
            if (event.data?.closing !== true) setLeaving(false);
          }),
          target.addListener('gestureCancel', () => setLeaving(false))
        );
      }
      current = current.getParent();
    }
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [navigation]);
  return leaving;
}
