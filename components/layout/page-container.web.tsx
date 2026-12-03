import { useLocale } from '@/lib/i18n';
import { useRouteSignature } from '@/lib/navigation/route-signature';
import { isRouteTransitionRunning } from '@/lib/navigation/view-transition';
import { RouteViewTransition } from '@/components/layout/route-view-transition';
import * as React from 'react';
import { View, type ViewInstance } from 'react-native';

const ENTER_MS = 220;
const EASE_SETTLE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * 데스크톱 셸의 본문 자리. 화면 전환(view-transition.web)에서 이 자리만 'cm-page' 로 따로 찍혀
 * 사이드바·상단바·플레이바는 가만히 있고 본문만 바뀐다.
 * View Transitions 를 쓰지 못하는 브라우저는 새 화면이 8px 아래에서 살짝 올라오며 나타나게 한다.
 */
export function PageContainer({ children }: { children: React.ReactNode }) {
  useLocale();
  const ref = React.useRef<ViewInstance>(null);
  const signature = useRouteSignature();
  const previous = React.useRef(signature);

  React.useEffect(() => {
    if (previous.current === signature) return;
    previous.current = signature;
    // View Transitions 가 이미 움직임을 맡았다
    if (isRouteTransitionRunning()) return;
    const element = ref.current as unknown as HTMLElement | null;
    if (!element || typeof element.animate !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.animate(
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: ENTER_MS, easing: EASE_SETTLE }
    );
  }, [signature]);

  return (
    <RouteViewTransition name="cm-page">
      <View ref={ref} className="min-h-0 flex-1">
        {children}
      </View>
    </RouteViewTransition>
  );
}
