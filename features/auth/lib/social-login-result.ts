import type { AuthSubmitResult } from '@/features/auth/lib/use-auth-submit';

/**
 * 소셜 로그인 창이 끝났는데 세션이 없을 때의 결과. 사람이 창을 닫았으면(cancel·dismiss) 조용히 끝낸다.
 * 로그인하고 돌아왔는데도 세션이 없으면(가입에 필요한 이름을 못 받았거나 추가 인증이 남음) 알려야 할 실패다
 */
export function resultWithoutSession(windowResult: string | undefined): AuthSubmitResult {
  return windowResult === 'cancel' || windowResult === 'dismiss' ? 'cancel' : 'error';
}
