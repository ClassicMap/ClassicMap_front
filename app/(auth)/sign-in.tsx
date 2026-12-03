import { useLocale } from '@/lib/i18n';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { SignInForm } from '@/features/auth/components/sign-in-form';
import { useAuth } from '@clerk/clerk-expo';
import { useIsFocused } from 'expo-router/react-navigation';
import * as WebBrowser from 'expo-web-browser';
import * as React from 'react';
import { useAfterSignedIn } from '@/features/auth/lib/use-auth-submit';
import { Platform } from 'react-native';
import { goBackOr } from '@/lib/navigation/go';

export default function SignInScreen() {
  useLocale();
  const { isSignedIn } = useAuth();

  // 로그인되면(소셜 로그인 포함) 단추의 ✓ 를 잠깐 보여 준 뒤 돌아간다. 위에 다른 화면(인증 코드·비밀번호
  // 재설정)이 떠 있으면 그 화면이 이동을 맡으므로 여기서는 하지 않는다(둘이 함께 옮겨 가입 폼으로 돌아갔다)
  const isFocused = useIsFocused();
  useAfterSignedIn(isSignedIn && isFocused, () => {
    // 웹·안드로이드 구현은 dismissBrowser가 undefined를 돌려준다. 닫을 인앱 브라우저는 iOS에만 남는다
    if (Platform.OS !== 'web') Promise.resolve(WebBrowser.dismissBrowser()).catch(() => {});
    goBackOr('/home', { web: 'replace' });
  });

  return (
    <AuthShell onClose={() => goBackOr('/home', { web: 'replace' })}>
      <SignInForm />
    </AuthShell>
  );
}
