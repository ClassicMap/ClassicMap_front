import type { VideoPlayer } from 'expo-video';
import * as React from 'react';

/**
 * 앱(클립 방식)의 루트 플레이어를 자리들에 빌려주는 곳. 플레이어는 루트 호스트가 하나 만들고,
 * 지금 고른 자리(비교 화면·미니 플레이어)가 그 플레이어로 자기 안에 영상 화면을 그린다.
 * 클립을 못 받으면 그 연주 번호를 `failedId` 에 적고, 자리는 안내와 다시 시도 단추를 보인다.
 */
interface ShellVideoState {
  player: VideoPlayer | null;
  /** 클립을 불러오지 못한 연주 */
  failedId: number | null;
}

let state: ShellVideoState = { player: null, failedId: null };
let retryHandler: (() => void) | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<ShellVideoState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export const shellVideo = {
  /** 루트 호스트가 플레이어와 다시 불러오기를 건다. 떼는 함수를 돌려준다 */
  attach(player: VideoPlayer, retry: () => void) {
    retryHandler = retry;
    set({ player });
    return () => {
      if (state.player !== player) return;
      retryHandler = null;
      set({ player: null, failedId: null });
    };
  },
  reportFailed(performanceId: number | null) {
    if (state.failedId !== performanceId) set({ failedId: performanceId });
  },
  retry() {
    retryHandler?.();
  },
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useShellVideo<T>(selector: (value: ShellVideoState) => T): T {
  return React.useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(state)
  );
}
