import { useShellVideo } from '@/features/player/lib/shell-video';
import { useLocale } from '@/lib/i18n';
import {
  type NativeSurfaceTarget,
  registerNativeSurface,
  surfaceRects,
  useNativeSurface,
} from '@/lib/player/native-surface';
import { useNativeVideoMode } from '@/lib/player/native-video-mode';
import { cn } from '@/lib/utils';
import { VideoView } from 'expo-video';
import * as React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { measure, useAnimatedRef, useFrameCallback } from 'react-native-reanimated';

interface MiniVideoTargetProps {
  width: number;
  height: number;
  className?: string;
}

/** 루트의 비교 영상이 미니 플레이어로 올 때 뜨는 작은 자리 (네이티브). 이번 실행의 방식에 따라 그린다 */
export function MiniVideoTarget(props: MiniVideoTargetProps) {
  useLocale();
  const mode = useNativeVideoMode();
  if (mode === 'clip') return <ClipMiniTarget {...props} />;
  if (mode === 'youtube') return <YoutubeMiniTarget {...props} />;
  return (
    <View
      className={cn('overflow-hidden rounded-md bg-black', props.className)}
      style={{ width: props.width, height: props.height }}
    />
  );
}

const MINI_TARGET: NativeSurfaceTarget = { kind: 'mini', bandTop: 0, bandBottom: 0, radius: 6 };

/** 클립 방식: 비교 화면 자리가 없을 때 루트 플레이어로 이 안에 영상 화면을 그린다. 누름은 미니 플레이어가 받는다 */
function ClipMiniTarget({ width, height, className }: MiniVideoTargetProps) {
  useLocale();
  React.useEffect(() => registerNativeSurface(MINI_TARGET), []);
  const active = useNativeSurface() === MINI_TARGET;
  const player = useShellVideo((state) => state.player);
  return (
    <View
      pointerEvents="none"
      className={cn('overflow-hidden rounded-md bg-black', className)}
      style={{ width, height }}>
      {active && player ? (
        <VideoView
          player={player}
          nativeControls={false}
          contentFit="cover"
          surfaceType="textureView"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
}

/** YouTube 방식(되돌리기용): 루트의 YouTube 가 화면 좌표로 따라오는 작은 자리 */
function YoutubeMiniTarget({ width, height, className }: MiniVideoTargetProps) {
  useLocale();
  const ref = useAnimatedRef<View>();
  const { height: windowHeight } = useWindowDimensions();

  // 처음 배치되기 전에 재면 Reanimated가 경고를 낸다. 배치된 뒤부터 잰다
  const [laidOut, setLaidOut] = React.useState(false);
  const tracker = useFrameCallback(() => {
    const frame = measure(ref);
    if (!frame) return;
    const previous = surfaceRects.mini.value;
    if (previous.x === frame.pageX && previous.y === frame.pageY && previous.width === frame.width)
      return;
    surfaceRects.mini.value = {
      x: frame.pageX,
      y: frame.pageY,
      width: frame.width,
      height: frame.height,
    };
  }, false);

  React.useEffect(() => {
    tracker.setActive(laidOut);
  }, [laidOut, tracker]);

  React.useEffect(() => {
    return registerNativeSurface({ kind: 'mini', bandTop: 0, bandBottom: windowHeight, radius: 6 });
  }, [windowHeight]);

  return (
    <Animated.View
      ref={ref}
      collapsable={false}
      onLayout={() => setLaidOut(true)}
      className={cn('overflow-hidden rounded-md bg-black', className)}
      style={{ width, height }}
    />
  );
}
