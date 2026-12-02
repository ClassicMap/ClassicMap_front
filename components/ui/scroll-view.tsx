import * as React from 'react';
import { Platform, ScrollView as RNScrollView, type ScrollViewInstance } from 'react-native';

/** ref 타입. RN 처럼 `useRef<ScrollView>` 로 쓴다 */
export type ScrollView = ScrollViewInstance;

type ScrollViewProps = React.ComponentProps<typeof RNScrollView> & {
  ref?: React.Ref<ScrollViewInstance>;
};

/**
 * 앱 스크롤 기본값을 한곳에서 정한다. 넘긴 값이 늘 이긴다. 웹 구현은 scroll-view.web.tsx
 * - 세로: 내용이 화면보다 짧으면 출렁이지 않는다. 다만 iOS 는 출렁임이 꺼져 있으면 짧은 내용에서 끌기가
 *   시작되지 않으니, 당겨서 새로고침이 있거나 끌어서 자판을 내리는 스크롤(keyboardDismissMode)은 출렁임을 둔다
 * - 자판이 떠 있어도 누른 단추·칩이 바로 먹는다(빈 곳을 누르면 자판만 내려간다)
 * - 가로: iOS 상태 막대를 눌러 맨 위로 가기는 화면에 scrollsToTop 인 스크롤이 하나일 때만 된다. 가로 목록은 빠진다
 */
// eslint-disable-next-line @typescript-eslint/no-redeclare -- 컴포넌트와 ref 타입을 RN 처럼 같은 이름으로 낸다
export function ScrollView({ ref, ...props }: ScrollViewProps) {
  const vertical = !props.horizontal;
  const dragsKeyboard = props.keyboardDismissMode != null && props.keyboardDismissMode !== 'none';
  return (
    <RNScrollView
      ref={ref}
      alwaysBounceVertical={vertical ? props.refreshControl != null || dragsKeyboard : undefined}
      keyboardShouldPersistTaps="handled"
      scrollsToTop={Platform.OS === 'ios' ? vertical : undefined}
      {...props}
    />
  );
}
