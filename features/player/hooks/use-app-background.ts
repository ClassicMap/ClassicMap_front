import * as React from 'react';
import { AppState } from 'react-native';

function subscribe(listener: () => void) {
  const subscription = AppState.addEventListener('change', listener);
  return () => subscription.remove();
}

/**
 * 앱이 백그라운드에 있는지(홈으로 나감·화면 잠금). 제어 센터를 내리는 정도의 잠깐 가림(inactive)은 넣지 않는다
 */
export function useAppInBackground(): boolean {
  return React.useSyncExternalStore(
    subscribe,
    () => AppState.currentState === 'background',
    () => false
  );
}
