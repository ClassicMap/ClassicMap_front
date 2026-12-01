import { useLocale } from '@/lib/i18n';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { SignUpForm } from '@/features/auth/components/sign-up-form';
import { useAuth } from '@clerk/clerk-expo';
import * as WebBrowser from 'expo-web-browser';
import * as React from 'react';
import { useAfterSignedIn } from '@/features/auth/lib/use-auth-submit';
import { Platform } from 'react-native';
import { goBackOr } from '@/lib/navigation/go';

export default function SignUpScreen() {
  useLocale();
  const { isSignedIn } = useAuth();

  // 로그인되면(소셜 로그인 포함) 단추의 ✓ 를 잠깐 보여 준 뒤 돌아간다
  useAfterSignedIn(isSignedIn, () => {
    // 웹·안드로이드 구현은 dismissBrowser가 undefined를 돌려준다. 닫을 인앱 브라우저는 iOS에만 남는다
    if (Platform.OS !== 'web') Promise.resolve(WebBrowser.dismissBrowser()).catch(() => {});
    goBackOr('/home', { web: 'replace' });
  });

  return (
    <AuthShell onClose={() => goBackOr('/home', { web: 'replace' })}>
      <SignUpForm />
    </AuthShell>
  );
}
