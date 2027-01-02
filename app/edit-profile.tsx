import { FieldMessage, SubPage } from '@/features/account/components/sub-page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { translateClerkError } from '@/features/auth/lib/error-translator';
import { useAuth } from '@/hooks/use-auth';
import { t, useLocale } from '@/lib/i18n';
import { useUser } from '@clerk/clerk-expo';
import { Redirect } from 'expo-router';
import * as React from 'react';
import { View } from 'react-native';

function clerkMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'errors' in error) {
    const list = (error as { errors?: { message?: string }[] }).errors;
    if (list?.[0]?.message) return translateClerkError(list[0].message);
  }
  return t('이름을 바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.');
}

/** 계정 이름(로그인 계정의 성·이름). 공개 프로필의 표시 이름은 설정 > 프로필에서 바꾼다 */
export default function EditProfileScreen() {
  useLocale();
  const { user } = useUser();
  const { isSignedIn, loading } = useAuth();
  const [lastName, setLastName] = React.useState(user?.lastName || '');
  const [firstName, setFirstName] = React.useState(user?.firstName || '');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const save = async () => {
    if (!firstName.trim() || !lastName.trim()) {
      setError(t('성과 이름을 모두 입력해 주세요.'));
      return;
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      if (!user) throw new Error('signed_out');
      await user.update({ firstName: firstName.trim(), lastName: lastName.trim() });
      setSaved(true);
    } catch (err) {
      setError(clerkMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (!loading && !isSignedIn) return <Redirect href="/(auth)/sign-in" />;

  return (
    <SubPage
      title={t('계정 이름')}
      description={t(
        '로그인 계정에 쓰는 이름이에요. 공개 프로필에 보이는 이름은 설정 > 프로필에서 따로 바꿔요.'
      )}>
      <View className="gap-4">
        <View className="flex-row gap-3">
          <View className="flex-1 gap-1.5">
            <Label nativeID="lastName">{t('family::성')}</Label>
            <Input
              aria-labelledby="lastName"
              value={lastName}
              onChangeText={setLastName}
              editable={!saving}
            />
          </View>
          <View className="flex-1 gap-1.5">
            <Label nativeID="firstName">{t('given::이름')}</Label>
            <Input
              aria-labelledby="firstName"
              value={firstName}
              onChangeText={setFirstName}
              editable={!saving}
            />
          </View>
        </View>
        <FieldMessage error={error} success={saved ? t('이름을 바꿨어요.') : null} />
        <Button className="self-start rounded-full px-6" onPress={save} disabled={saving}>
          <Text>{saving ? t('저장 중…') : t('저장')}</Text>
        </Button>
        <Text variant="caption" className="mt-2 text-foreground-subtle">
          {t('이메일 주소는 계정 보안 때문에 바꿀 수 없어요.')}
        </Text>
      </View>
    </SubPage>
  );
}
