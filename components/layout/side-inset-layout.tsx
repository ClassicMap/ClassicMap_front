import * as React from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * 화면 내용을 좌우 안전 영역만큼 들인다. 가로로 눕힌 폰은 카메라 컷아웃·3버튼 내비가 옆에 온다.
 * 머리(헤더)는 스스로 들이므로 내비게이터의 `screenLayout` 으로 내용만 감싼다
 */
function SideInset({ skipLeft, children }: { skipLeft: boolean; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, paddingLeft: skipLeft ? 0 : insets.left, paddingRight: insets.right }}>
      {children}
    </View>
  );
}

type SideInsetScreenLayout = (props: {
  route: { name: string };
  children: React.ReactElement;
}) => React.ReactElement;

/**
 * 내비게이터 `screenLayout` 으로 넘길 감싸개. 안드로이드만 화면 방향이 풀려 있어서 다른 플랫폼은
 * 감싸지 않는다(웹·iOS 화면 구조를 그대로 둔다). `skipRoute` 는 감싸지 않을 화면(스스로 들이는 탭 묶음),
 * `skipLeft` 는 왼쪽을 다른 것(탭 레일)이 맡을 때다. 내비게이터가 함수로 불러서 매번 새로 만들어도 화면이 다시 붙지 않는다
 */
export function sideInsetScreenLayout({
  skipRoute,
  skipLeft = false,
}: { skipRoute?: string; skipLeft?: boolean } = {}): SideInsetScreenLayout | undefined {
  if (Platform.OS !== 'android') return undefined;
  return function SideInsetScreen({ route, children }) {
    return route.name === skipRoute ? (
      children
    ) : (
      <SideInset skipLeft={skipLeft}>{children}</SideInset>
    );
  };
}
