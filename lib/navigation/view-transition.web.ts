import { router } from 'expo-router';
import * as React from 'react';

/**
 * 웹 화면 전환. 앱 안 이동(push·replace·Link·뒤로 단추·탭 이동·비교 화면 단계 이동·브라우저 뒤로)을
 * React transition 안에서 처리하고, 본문을 React `<ViewTransition>` 으로 감싸 React 가 View Transitions API 를
 * 부르게 한다(route-view-transition). 이전 화면은 짧게 사라지고 새 화면은 살짝 올라오며 나타난다.
 * 모양은 global.css 의 '화면 전환' 절에 있다.
 *
 * SDK 58 의 expo-router 는 이동을 큐로 모아 React transition 으로 돌릴 수 있다(`setTransitionMode`).
 * 다만 `router.setParams` 는 큐를 타지 않아 비교 화면 단계 이동은 `runRouteTransition` 으로 직접 감싼다.
 * 지원하지 않는 브라우저·움직임 줄이기에서는 React 가 전환 없이 바로 바꾼다.
 */

let running = 0;
let watching = false;

/** 지금 돌고 있는 View Transition 수를 센다. 본문 진입 애니메이션이 전환과 겹치지 않게 본다 */
function watchViewTransitions() {
  if (watching || typeof document === 'undefined') return;
  if (typeof document.startViewTransition !== 'function') return;
  watching = true;
  const start = document.startViewTransition.bind(document);
  document.startViewTransition = ((...args: Parameters<typeof start>) => {
    const transition = start(...args);
    running += 1;
    transition.finished
      .catch(() => undefined)
      .finally(() => {
        running -= 1;
      });
    return transition;
  }) as typeof document.startViewTransition;
}

/** 루트 레이아웃이 부른다. 라우터가 붙은 뒤에 바꿔야 이미 만들어진 이동 큐에도 들어간다 */
export function useRouteTransitions(): void {
  React.useEffect(() => {
    watchViewTransitions();
    router.setTransitionMode('always');
  }, []);
}

/** 이동 큐를 타지 않는 이동(탭바 누름의 navigation.navigate, router.setParams)을 transition 으로 감싼다 */
export function runRouteTransition(navigate: () => void): void {
  React.startTransition(navigate);
}

/** 지금 View Transition 이 돌고 있는지. 아니면 본문 진입 애니메이션이 움직임을 맡는다 */
export function isRouteTransitionRunning(): boolean {
  return running > 0;
}
