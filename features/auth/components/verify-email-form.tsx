import { Button } from '@/components/ui/button';
import { SubmitMark } from '@/features/auth/components/submit-mark';
import { type AuthSubmitResult, useAuthSubmit } from '@/features/auth/lib/use-auth-submit';
import {
  AUTH_BUTTON_CLASS,
  AUTH_INPUT_CLASS,
  AuthHeading,
  FieldError,
} from '@/features/auth/components/auth-shell';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { translateClerkError } from '@/features/auth/lib/error-translator';
import { t, useLocale } from '@/lib/i18n';
import { useSignUp } from '@clerk/clerk-expo';
import { router, useLocalSearchParams } from 'expo-router';
import * as React from 'react';
import { Platform, type TextStyle, View } from 'react-native';
import { go } from '@/lib/navigation/go';

const RESEND_CODE_INTERVAL_SECONDS = 30;

const TABULAR_NUMBERS_STYLE: TextStyle = { fontVariant: ['tabular-nums'] };

export function VerifyEmailForm() {
  useLocale();
  const { signUp, setActive, isLoaded } = useSignUp();
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const [code, setCode] = React.useState('');
  const [error, setError] = React.useState('');
  const { countdown, restartCountdown } = useCountdown(RESEND_CODE_INTERVAL_SECONDS);

  const submit = useAuthSubmit();

  async function onSubmit() {
    // ✓ 를 잠깐 보여 준 뒤 가입·인증 화면을 모두 닫고 홈으로 (아래 화면들이 하나씩만 닫혀 가입 폼이 남던 문제).
    // 앱은 go 가 루트 스택을 탭 묶음까지 꺼낸다. 웹은 이 화면만 닫고 가입 화면을 홈으로 바꿔 끼운다
    // (dismissAll 은 가입 전에 보던 화면까지 닫는다)
    if ((await submit.run(verify)) !== 'done') return;
    if (Platform.OS === 'web' && router.canDismiss()) router.dismiss();
    go('/home', { web: 'replace' });
  }

  async function verify(): Promise<AuthSubmitResult> {
    if (!isLoaded) return 'cancel';
    try {
      // Use the code the user provided to attempt verification
      const signUpAttempt = await signUp.attemptEmailAddressVerification({
        code,
      });

      // If verification was completed, set the session to active
      // and redirect the user
      if (signUpAttempt.status === 'complete') {
        await setActive({ session: signUpAttempt.createdSessionId });
        return 'done';
      }
      setError(t('인증을 마치지 못했어요. 코드를 다시 받아 입력해 주세요.'));
      return 'error';
    } catch (err: any) {
      // See https://go.clerk.com/mRUDrIe for more info on error handling

      // Clerk 에러 처리
      if (err?.errors && Array.isArray(err.errors)) {
        const message = err.errors[0]?.message || err.errors[0]?.longMessage || '';
        setError(translateClerkError(message));
        return 'error';
      }

      // 기본 에러 처리
      if (err instanceof Error) {
        setError(translateClerkError(err.message));
      }
      return 'error';
    }
  }

  async function onResendCode() {
    if (!isLoaded) return;

    try {
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      restartCountdown();
    } catch (err: any) {
      // See https://go.clerk.com/mRUDrIe for more info on error handling

      // Clerk 에러 처리
      if (err?.errors && Array.isArray(err.errors)) {
        const message = err.errors[0]?.message || err.errors[0]?.longMessage || '';
        setError(translateClerkError(message));
        return 'error';
      }

      // 기본 에러 처리
      if (err instanceof Error) {
        setError(translateClerkError(err.message));
      }
      return 'error';
    }
  }

  return (
    <View>
      <AuthHeading
        title={t('이메일 인증')}
        description={t(
          '{email}로 보낸 인증 코드를 입력해 주세요. 메일이 안 보이면 스팸함도 확인해 주세요.',
          {
            email: email || t('입력한 이메일'),
          }
        )}
      />
      <View className="gap-4">
        <View className="gap-1.5">
          <Label htmlFor="code">{t('인증 코드')}</Label>
          <Input
            id="code"
            autoCapitalize="none"
            aria-invalid={Boolean(error)}
            className={`${AUTH_INPUT_CLASS} font-mono tracking-[0.3em]`}
            onChangeText={setCode}
            returnKeyType="send"
            keyboardType="numeric"
            autoComplete="sms-otp"
            textContentType="oneTimeCode"
            onSubmitEditing={onSubmit}
          />
          <FieldError message={error} />
        </View>
        <Button
          className={AUTH_BUTTON_CLASS}
          onPress={onSubmit}
          aria-busy={submit.status === 'pending'}>
          <SubmitMark status={submit.status} tone="primary" />
          <Text className="font-bold">{t('인증하고 시작하기')}</Text>
        </Button>
        <View className="flex-row items-center justify-center gap-4">
          <Button variant="link" size="sm" disabled={countdown > 0} onPress={onResendCode}>
            <Text className="text-caption">
              {t('코드 다시 받기')}{' '}
              {countdown > 0 ? (
                <Text className="text-caption" style={TABULAR_NUMBERS_STYLE}>
                  {t('({n}초)', { n: countdown })}
                </Text>
              ) : null}
            </Text>
          </Button>
          <Button variant="link" size="sm" onPress={() => router.back()}>
            <Text className="text-caption text-foreground-muted">{t('취소')}</Text>
          </Button>
        </View>
      </View>
    </View>
  );
}

function useCountdown(seconds = 30) {
  const [countdown, setCountdown] = React.useState(seconds);
  const intervalRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  const startCountdown = React.useCallback(() => {
    setCountdown(seconds);

    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }

    intervalRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [seconds]);

  React.useEffect(() => {
    startCountdown();

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [startCountdown]);

  return { countdown, restartCountdown: startCountdown };
}
