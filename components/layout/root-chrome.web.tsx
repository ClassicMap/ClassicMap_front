import { useLocale } from '@/lib/i18n';
import { isBarePath } from '@/components/layout/bare-paths';
import { RouteProgress } from '@/components/layout/route-progress';
import { AutoplayTasteFeed } from '@/features/player/components/autoplay-taste-feed';
import { ComparePlayerHost } from '@/features/player/components/compare-player-host';
import { MiniPlayerBar } from '@/features/player/components/mini-player-bar';
import { QueueActionSheet } from '@/features/player/components/queue-action-sheet';
import { AppShell } from '@/components/layout/app-shell';
import { RouteViewTransition } from '@/components/layout/route-view-transition';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { usePathname } from 'expo-router';
import * as React from 'react';
import { View } from 'react-native';

/**
 * 데스크톱 웹 셸을 루트에서 씌운다 (설계 문서 6.0).
 * 탭 화면뿐 아니라 아티스트·작곡가·공연 상세에서도 사이드바가 남는다.
 */
export function RootChrome({ children }: { children: React.ReactNode }) {
  useLocale();
  const { nav } = useBreakpoint();
  const pathname = usePathname();
  // 비교 영상은 앱 전체에 하나만 두고 라우트 밖에 둔다. 화면을 오가도, 창 폭이 바뀌어도 같은 요소라 재생이 이어진다.
  // 로그인·가입 같은 단독 화면도 영상(host)은 같은 열쇠로 남겨 듣던 곡이 끊기지 않게 한다(재생 바만 없다)
  if (isBarePath(pathname)) {
    return (
      <>
        <React.Fragment key="content">{children}</React.Fragment>
        <ComparePlayerHost key="host" />
      </>
    );
  }
  return (
    <>
      <React.Fragment key="content">
        {nav === 'tabs' ? (
          // 좁은 화면은 탭바·머리까지 한 장으로 엇갈려 바뀐다(global.css 'cm-mobile').
          // 감쌀 DOM 이 여럿이면 React 가 이름 뒤에 _1 을 붙여 CSS 가 안 맞으니 한 겹으로 감싼다
          <RouteViewTransition name="cm-mobile">
            <View className="flex-1">{children}</View>
          </RouteViewTransition>
        ) : (
          <AppShell nav={nav}>{children}</AppShell>
        )}
      </React.Fragment>
      {nav === 'tabs' ? <MiniPlayerBar key="mini" /> : null}
      {nav === 'tabs' ? <RouteProgress key="progress" placement="viewport" /> : null}
      <ComparePlayerHost key="host" />
      <AutoplayTasteFeed key="taste" />
      {/* 좁은 화면(터치)의 대기열 동작 시트 */}
      {nav === 'tabs' ? <QueueActionSheet key="queue-actions" /> : null}
    </>
  );
}
