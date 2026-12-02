import { Platform } from 'react-native';

/**
 * 앱 탭바 크기 (dp). 탭바를 그리는 곳(components/layout/tabs-layout.tsx)과 탭바를 비켜 앉는 조각
 * (미니 플레이어, 루트 영상 자리)이 함께 본다. 데스크톱 웹 셸은 shell-layout.ts
 */
export const APP_TAB_BAR = {
  /** 아래 탭바의 아이콘·글자 칸 높이 (안전 영역·아래 여백 빼고) */
  height: 58,
  /** 왼쪽 레일 폭 (안전 영역 빼고) */
  railWidth: 80,
} as const;

/**
 * 창 높이가 이보다 낮으면(가로로 눕힌 폰) 탭바를 왼쪽 레일로 옮기고 머리를 줄인다.
 * 세로 폰(최소 640)·태블릿(가로여도 700 넘음)은 걸리지 않는다
 */
export const SHORT_WINDOW_HEIGHT = 500;

/** 안드로이드만 화면 방향이 풀려 있다(iOS 폰은 세로 고정). 웹은 셸·좁은 웹 레이아웃이 따로 정한다 */
export function isShortWindow(height: number): boolean {
  return Platform.OS === 'android' && height < SHORT_WINDOW_HEIGHT;
}

export interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** 탭바가 차지하는 자리. 레일이면 왼쪽 폭, 아래 탭바면 아래 높이가 0 이 아니다 */
export interface AppTabBarFrame {
  rail: boolean;
  /** 화면 아래에서 탭바 윗선까지 (안전 영역 포함). 레일이면 0 */
  bottom: number;
  /** 화면 왼쪽에서 레일 오른쪽 선까지 (안전 영역 포함). 아래 탭바면 0 */
  left: number;
}

/** 아래 탭바의 아래 여백. 안드로이드는 제스처 막대만큼 띄우고 iOS 는 고정값 */
export function bottomTabPadding(insetBottom: number): number {
  return Platform.OS === 'android' ? insetBottom + 8 : 20;
}

export function appTabBarFrame(insets: Insets, rail: boolean): AppTabBarFrame {
  if (rail) return { rail, bottom: 0, left: APP_TAB_BAR.railWidth + insets.left };
  return { rail, bottom: APP_TAB_BAR.height + bottomTabPadding(insets.bottom), left: 0 };
}
