import { router } from 'expo-router';
import * as React from 'react';

/**
 * 웹 화면 전환. 앱 안 이동(push·replace·Link·뒤로 단추·탭 이동·비교 화면 단계 이동·브라우저 뒤로)을
 * React transition 안에서 처리하고, 본문을 React `<ViewTransition name="cm-page">` 로 감싸
 * React 가 View Transitions API 를 부르게 한다(page-container.web). 이전 화면은 짧게 사라지고
 * 새 화면은 살짝 올라오며 나타난다. 모양은 global.css 의 '화면 전환' 절에 있다.
 *
 * SDK 58 의 expo-router 는 이동을 큐로 모아 React transition 으로 돌릴 수 있다(`setTransitionMode`).
 * 예전처럼 expo-router 안쪽 모듈(routingQueue·router-store)을 덮어쓰지 않는다.
 * 지원하지 않는 브라우저·움직임 줄이기에서는 React 가 전환 없이 바로 바꾼다.
 */

interface ViewTransitionDocument {
  startViewTransition?: unknown;
}

/** 루트 레이아웃이 부른다. 라우터가 붙은 뒤에 바꿔야 이미 만들어진 이동 큐에도 들어간다 */
export function useRouteTransitions(): void {
  React.useEffect(() => {
    router.setTransitionMode('always');
  }, []);
}

/** 라우터를 거치지 않는 이동(탭바 누름의 navigation.navigate)도 transition 으로 감싼다 */
export function runRouteTransition(navigate: () => void): void {
  React.startTransition(navigate);
}

/**
 * 이동이 View Transitions 로 움직이는지. 그렇지 않은 브라우저·움직임 줄이기에서는 본문 진입 애니메이션이 맡는다
 */
export function isRouteTransitionRunning(): boolean {
  if (typeof document === 'undefined') return false;
  if (typeof (document as ViewTransitionDocument).startViewTransition !== 'function') return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
