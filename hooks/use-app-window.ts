import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { appTabBarFrame, isShortWindow, type AppTabBarFrame } from '@/lib/layout/app-tab-bar';

/** 큰 그림(배너·대표 카드)이 가로 창에서 차지해도 되는 창 높이 비율. 비교 영상(use-stage-max-size)과 같다 */
const HERO_MAX_HEIGHT_RATIO = 0.6;

/** 창 높이가 낮은가(가로로 눕힌 안드로이드 폰). 웹·iOS 는 늘 false */
export function useShortWindow(): boolean {
  const { height } = useWindowDimensions();
  return isShortWindow(height);
}

/**
 * 앱이 가로로 놓였는가(가로 폰·가로 태블릿). 화면 방향이 풀린 안드로이드만 본다.
 * iOS 는 세로 고정, 웹은 셸·좁은 웹 레이아웃이 정하므로 늘 false
 */
export function useAppLandscape(): boolean {
  const { width, height } = useWindowDimensions();
  return Platform.OS === 'android' && width > height;
}

/**
 * 앱에서 큰 그림이 넘지 않을 높이. 가로 창에서 배너가 화면을 다 덮지 않게 창 높이 비율로 막는다.
 * 세로 창·웹은 막지 않는다(undefined)
 */
export function useHeroMaxHeight(): number | undefined {
  const { height } = useWindowDimensions();
  return useAppLandscape() ? Math.round(height * HERO_MAX_HEIGHT_RATIO) : undefined;
}

/** 앱 탭바가 지금 차지하는 자리. 창 높이가 낮으면 왼쪽 레일, 아니면 아래 탭바 */
export function useAppTabBarFrame(): AppTabBarFrame {
  const insets = useSafeAreaInsets();
  return appTabBarFrame(insets, useShortWindow());
}
