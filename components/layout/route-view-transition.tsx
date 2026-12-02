import { useRouteSignature } from '@/lib/navigation/route-signature';
import * as React from 'react';

/**
 * 웹 전용(page-container.web·root-chrome.web). 화면이 바뀐 transition 에서만 View Transitions 로 움직인다.
 * SDK 58 의 expo-router 는 한 번 이동에 transition 을 두 번 돌린다(이동, 뒤따르는 상태 맞추기).
 * 두 번째에도 본문이 다시 사라졌다 나타나 깜빡였으니, 주소가 그대로인 갱신은 움직이지 않는다
 */
export function RouteViewTransition({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode;
}) {
  const signature = useRouteSignature();
  const committed = React.useRef(signature);
  React.useEffect(() => {
    committed.current = signature;
  }, [signature]);
  // 렌더 중 읽는 값은 마지막으로 화면에 그린 주소다. 이번 렌더가 다른 주소면 이동이다
  // eslint-disable-next-line react-hooks/refs
  const routeChanged = committed.current !== signature;
  return (
    <React.ViewTransition name={name} update={routeChanged ? 'auto' : 'none'}>
      {children}
    </React.ViewTransition>
  );
}
