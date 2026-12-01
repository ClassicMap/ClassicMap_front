import { haptics } from '@/lib/haptics';
import * as React from 'react';

export type AuthSubmitStatus = 'idle' | 'pending' | 'done';

/** 제출 결과. cancel 은 사용자가 소셜 로그인 창을 닫은 경우처럼 아무 신호도 내지 않는다 */
export type AuthSubmitResult = 'done' | 'error' | 'cancel';

/** 성공 표시(✓)를 보여 주는 시간. 이만큼 기다린 뒤 화면을 옮긴다 */
export const AUTH_DONE_MS = 650;

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/**
 * 로그인·가입 제출 상태. 누르면 단추에 도는 표시가, 성공하면 ✓ 가 뜨고 손끝 신호가 온다.
 * 성공하면 ✓ 를 잠깐 보여 준 뒤 resolve 하므로, 화면 이동은 `run` 이 끝난 다음에 한다.
 * 성공한 뒤에는 다시 누를 수 없다(화면이 곧 바뀐다).
 */
export function useAuthSubmit() {
  const [status, setStatus] = React.useState<AuthSubmitStatus>('idle');
  const locked = React.useRef(false);

  const run = React.useCallback(
    async (task: () => Promise<AuthSubmitResult>): Promise<AuthSubmitResult> => {
      if (locked.current) return 'cancel';
      locked.current = true;
      setStatus('pending');
      let result: AuthSubmitResult = 'error';
      try {
        result = await task();
      } finally {
        if (result === 'done') {
          setStatus('done');
          haptics.success();
        } else {
          locked.current = false;
          setStatus('idle');
          if (result === 'error') haptics.error();
        }
      }
      if (result === 'done') await wait(AUTH_DONE_MS);
      return result;
    },
    []
  );

  /** 중간 단계(인증 코드 보내기 등): 보내는 동안만 도는 표시를 보이고 ✓ 없이 끝낸다 */
  const track = React.useCallback(async (task: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setStatus('pending');
    try {
      await task();
    } finally {
      locked.current = false;
      setStatus('idle');
    }
  }, []);

  return { status, run, track };
}

/**
 * 로그인 상태가 되면 ✓ 가 보일 만큼 기다렸다가 `onSignedIn` 을 한 번 부른다.
 * 소셜 로그인처럼 상태 변화를 보고 화면을 옮기는 곳에서 쓴다.
 */
export function useAfterSignedIn(isSignedIn: boolean | undefined, onSignedIn: () => void) {
  const latest = React.useRef(onSignedIn);
  latest.current = onSignedIn;
  React.useEffect(() => {
    if (!isSignedIn) return;
    const timer = setTimeout(() => latest.current(), AUTH_DONE_MS);
    return () => clearTimeout(timer);
  }, [isSignedIn]);
}
