import { HeaderHeightContext } from '@react-navigation/elements';
import { useScrollToTop } from '@react-navigation/native';
import * as React from 'react';
import { Platform, type ScrollView, type ScrollViewProps } from 'react-native';

/**
 * iOS는 탭 헤더·탭바를 콘텐츠 위에 띄우고 뒤를 흐린다 (설계 5.4).
 * 안드로이드·웹은 불투명 크롬이라 화면이 따로 여백을 둘 필요가 없다.
 */
export const TAB_CHROME_TRANSLUCENT = Platform.OS === 'ios';

/** 떠 있는 탭 헤더에 가려지는 높이. 불투명 크롬이거나 헤더가 없으면 0 */
export function useTabHeaderInset(): number {
  const headerHeight = React.useContext(HeaderHeightContext) ?? 0;
  return TAB_CHROME_TRANSLUCENT ? headerHeight : 0;
}

type TabScrollInsets = Pick<
  ScrollViewProps,
  'contentInset' | 'contentOffset' | 'scrollIndicatorInsets' | 'contentInsetAdjustmentBehavior'
> & { ref?: React.RefObject<ScrollView | null> };

/** 웹은 탭을 다시 눌러도 그대로 둔다(브라우저 동작). 플랫폼은 실행 중 바뀌지 않으니 훅 순서가 같다 */
const useScrollToTopOnApp: typeof useScrollToTop =
  Platform.OS === 'web' ? () => {} : useScrollToTop;

/**
 * 앱에서 보고 있는 탭을 다시 누르면 이 ref 의 스크롤이 `top` 으로 올라간다. 웹은 ref 를 주지 않는다.
 * 탭 밖 스택 화면에서는 저절로 꺼진다
 */
export function useTabScrollToTop(top = 0): React.RefObject<ScrollView | null> | undefined {
  const ref = React.useRef<ScrollView>(null);
  const target = React.useMemo(
    () => ({ current: { scrollToTop: () => ref.current?.scrollTo({ y: top, animated: true }) } }),
    [top]
  );
  useScrollToTopOnApp(target);
  return Platform.OS === 'web' ? undefined : ref;
}

/**
 * 탭 화면의 세로 스크롤에 붙인다. 패딩이 아니라 contentInset이라
 * 당겨서 새로고침 표시가 헤더 아래에서 나오고, 스크롤하면 콘텐츠가 헤더 뒤로 지나간다.
 * 앱은 보고 있는 탭을 다시 누르면 맨 위로 올라간다(떠 있는 헤더 높이만큼 위가 맨 위다)
 */
export function useTabScrollInsets(): TabScrollInsets {
  const inset = useTabHeaderInset();
  const ref = useTabScrollToTop(-inset);
  return React.useMemo(
    () => ({
      ...(ref ? { ref } : null),
      ...(inset > 0
        ? {
            contentInset: { top: inset },
            contentOffset: { x: 0, y: -inset },
            scrollIndicatorInsets: { top: inset },
            contentInsetAdjustmentBehavior: 'never' as const,
          }
        : null),
    }),
    [inset, ref]
  );
}
