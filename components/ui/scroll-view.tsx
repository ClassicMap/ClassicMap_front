import * as React from 'react';
import { Platform, ScrollView as RNScrollView } from 'react-native';

/** ref 타입. RN 처럼 `useRef<ScrollView>` 로 쓴다 */
export type ScrollView = RNScrollView;

type ScrollViewProps = React.ComponentProps<typeof RNScrollView> & {
  ref?: React.Ref<RNScrollView>;
};

/**
 * 앱 스크롤 기본값을 한곳에서 정한다(공모전헌터 앱과 같은 손맛). 넘긴 값이 늘 이긴다. 웹 구현은 scroll-view.web.tsx
 * - 세로: 내용이 화면보다 짧으면 출렁이지 않는다. 당겨서 새로고침이 있으면 짧아도 당겨져야 하니 출렁임을 둔다
 * - 세로: 자판이 떠 있어도 누른 단추가 바로 먹는다(빈 곳을 누르면 자판만 내려간다)
 * - 가로: iOS 상태 막대를 눌러 맨 위로 가기는 화면에 scrollsToTop 인 스크롤이 하나일 때만 된다. 가로 목록은 빠진다
 */
// eslint-disable-next-line @typescript-eslint/no-redeclare -- 컴포넌트와 ref 타입을 RN 처럼 같은 이름으로 낸다
export function ScrollView({ ref, ...props }: ScrollViewProps) {
  const vertical = !props.horizontal;
  return (
    <RNScrollView
      ref={ref}
      alwaysBounceVertical={vertical ? props.refreshControl != null : undefined}
      keyboardShouldPersistTaps={vertical ? 'handled' : undefined}
      scrollsToTop={Platform.OS === 'ios' ? vertical : undefined}
      {...props}
    />
  );
}
