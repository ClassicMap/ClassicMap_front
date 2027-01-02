import {
  type PagedListState,
  type ScrollExtent,
  shouldFetchOnScroll,
  shouldFetchToFill,
} from '@/lib/layout/next-page';
import * as React from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

interface PagedQuery extends PagedListState {
  data: unknown;
  fetchNextPage: (options?: { cancelRefetch?: boolean }) => Promise<unknown>;
}

/** 쿼리 상태가 바뀐 뒤 새 내용의 높이가 재질 때까지 기다리는 시간 */
const SETTLE_MS = 100;

/**
 * 쪽으로 받는 목록의 세로 ScrollView 에 펼친다. 끝 가까이 스크롤하면 다음 쪽을 받고,
 * 넓은 창이나 세로 태블릿처럼 받은 쪽이 화면을 다 못 채워 스크롤할 수 없으면 이어서 받는다.
 * 목록을 쪽으로 받지 않는 동안은 null 을 넘긴다
 */
export function useNextPage(query: PagedQuery | null) {
  const latest = React.useRef(query);
  latest.current = query;
  const extent = React.useRef<ScrollExtent>({ viewport: 0, content: 0, offset: 0 });

  const fetchIf = React.useCallback((should: typeof shouldFetchToFill) => {
    const current = latest.current;
    // 크기 이벤트가 잇달아 와도 앞의 요청을 취소하고 다시 부르지 않게 한다
    if (current && should(extent.current, current))
      void current.fetchNextPage({ cancelRefetch: false });
  }, []);

  // 뼈대와 받은 목록의 높이가 같으면 크기 이벤트가 오지 않아서, 상태가 바뀔 때도 한 번 더 본다
  const data = query?.data;
  const isFetching = query?.isFetching;
  React.useEffect(() => {
    const timer = setTimeout(() => fetchIf(shouldFetchToFill), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [data, fetchIf, isFetching]);

  return React.useMemo(
    () => ({
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        extent.current = {
          viewport: nativeEvent.layoutMeasurement.height,
          content: nativeEvent.contentSize.height,
          offset: nativeEvent.contentOffset.y,
        };
        fetchIf(shouldFetchOnScroll);
      },
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
        extent.current.viewport = nativeEvent.layout.height;
        fetchIf(shouldFetchToFill);
      },
      onContentSizeChange: (_width: number, height: number) => {
        extent.current.content = height;
        fetchIf(shouldFetchToFill);
      },
    }),
    [fetchIf]
  );
}
