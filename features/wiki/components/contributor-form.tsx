import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Text } from '@/components/ui/text';
import { flagEmoji } from '@/features/wiki/lib/format';
import { isWikiError, type Contributor } from '@/lib/api/wiki';
import { countryCodes, countryName } from '@/lib/data/nationalities';
import { t, useLocale } from '@/lib/i18n';
import { useSaveContributor } from '@/lib/query/hooks/use-wiki';
import { THEME } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { useColorScheme } from 'nativewind';
import { type Href, useRouter } from 'expo-router';
import { CheckIcon } from 'lucide-react-native';
import { Icon } from '@/components/ui/icon';
import * as React from 'react';
import { Pressable, Switch, View } from 'react-native';

const NICKNAME = /^[\p{L}\p{N}_.-]{2,20}$/u;

/** 기기 지역(ko-KR 의 KR)을 나라 기본값으로. 표에 없으면 대한민국 */
function deviceCountry(): string {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    const region = /[-_]([A-Z]{2})\b/.exec(locale)?.[1];
    if (region && countryCodes().includes(region)) return region;
  } catch {
    // 지역을 못 읽으면 기본값
  }
  return 'KR';
}

function nicknameProblem(value: string): string | null {
  const nickname = value.trim();
  if (!nickname) return null;
  if ([...nickname].length < 2 || [...nickname].length > 20) return t('닉네임은 2~20자입니다.');
  if (!NICKNAME.test(nickname)) {
    return t('닉네임에는 글자, 숫자, 밑줄(_), 마침표(.), 하이픈(-)만 쓸 수 있습니다.');
  }
  return null;
}

/**
 * 처음 고치기 전에 한 번 정하는 닉네임·나라·국기·동의(First 보드).
 * 이미 정했는데 약관이 바뀌었으면 같은 양식을 채운 채로 다시 동의만 받는다.
 */
export function ContributorForm({
  userId,
  current,
  onDone,
  onCancel,
}: {
  userId: string;
  current: Contributor | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  useLocale();
  const router = useRouter();
  const { colorScheme } = useColorScheme();
  const theme = THEME[colorScheme === 'dark' ? 'dark' : 'light'];
  const save = useSaveContributor(userId);
  const [nickname, setNickname] = React.useState(current?.nickname ?? '');
  const [country, setCountry] = React.useState(current?.countryCode || deviceCountry());
  const [showFlag, setShowFlag] = React.useState(current?.showFlag ?? true);
  const [agreed, setAgreed] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [takenNickname, setTakenNickname] = React.useState<string | null>(null);

  const countries = React.useMemo(
    () =>
      countryCodes()
        .map((code) => ({ value: code, label: countryName(code) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    []
  );
  const trimmed = nickname.trim();
  const problem =
    nicknameProblem(nickname) ??
    (takenNickname && takenNickname === trimmed
      ? t('다른 사람이 쓰는 닉네임입니다. 다른 닉네임을 정해 주세요.')
      : null);
  const ready = trimmed.length > 0 && !problem && agreed && !save.isPending;
  const renewing = current !== null;

  const submit = () => {
    if (!ready) return;
    setServerError(null);
    save.mutate(
      { nickname: trimmed, countryCode: country, showFlag },
      {
        onSuccess: onDone,
        onError: (error) => {
          if (isWikiError(error, 'nickname_taken')) setTakenNickname(trimmed);
          else if (isWikiError(error, 'invalid') && error.message) setServerError(error.message);
          else setServerError(t('저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'));
        },
      }
    );
  };

  return (
    <View className="w-full max-w-[520px] gap-5 self-center rounded-2xl border border-border bg-surface-1 p-5 web:bg-surface-2 sm:p-7">
      <View className="gap-1.5">
        <Text variant="title3">
          {renewing
            ? t('약관이 바뀌어 다시 동의가 필요합니다')
            : t('처음 고치기 전에 한 번만 정합니다')}
        </Text>
        <Text variant="bodySm" className="text-foreground-muted">
          {t('고친 글에는 닉네임과 나라가 함께 표시됩니다.')}
        </Text>
      </View>

      <View className="gap-1.5">
        <Label nativeID="wiki-nickname">{t('닉네임')}</Label>
        <Input
          aria-labelledby="wiki-nickname"
          value={nickname}
          onChangeText={setNickname}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={40}
          aria-invalid={!!problem}
          editable={!save.isPending}
          className="h-11"
        />
        <Text
          variant="caption"
          accessibilityRole={problem ? 'alert' : undefined}
          className={problem ? 'text-destructive' : 'text-foreground-subtle'}>
          {problem ?? t('2~20자, 다른 사람과 겹치지 않아야 합니다.')}
        </Text>
      </View>

      <View className="gap-1.5">
        <Label nativeID="wiki-country">{t('나라')}</Label>
        <Select value={country} onValueChange={setCountry} items={countries}>
          <SelectTrigger aria-label={t('나라')} className="h-11 w-full">
            <SelectValue placeholder={t('나라를 고르세요')} />
          </SelectTrigger>
          <SelectContent className="max-h-80">
            {countries.map((item) => (
              <SelectItem key={item.value} value={item.value} label={item.label} />
            ))}
          </SelectContent>
        </Select>
      </View>

      <View className="flex-row items-center justify-between gap-3">
        <Text className="flex-1 text-body text-foreground">{t('글 옆에 국기 보이기')}</Text>
        <Switch
          value={showFlag}
          onValueChange={setShowFlag}
          trackColor={{ true: theme.primary, false: theme.border }}
          thumbColor={theme.foreground}
          {...{ activeThumbColor: theme.primaryForeground }}
          accessibilityLabel={t('글 옆에 국기 보이기')}
        />
      </View>

      <View className="gap-1 rounded-xl bg-background px-4 py-3">
        <Text variant="micro">{t('이렇게 보입니다')}</Text>
        <View className="flex-row flex-wrap items-center gap-x-1.5">
          {showFlag ? <Text className="text-label">{flagEmoji(country)}</Text> : null}
          <Text className="text-label font-semibold text-foreground">{trimmed || t('닉네임')}</Text>
          <Text variant="micro">{t('방금 「요약」 고침')}</Text>
        </View>
      </View>

      <Pressable
        onPress={() => setAgreed((value) => !value)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agreed }}
        className="flex-row items-start gap-3 border-t border-border pt-4">
        <View
          className={cn(
            'mt-0.5 size-5 items-center justify-center rounded border',
            agreed ? 'border-primary bg-primary' : 'border-border-strong'
          )}>
          {agreed ? <Icon as={CheckIcon} size={14} className="text-primary-foreground" /> : null}
        </View>
        <Text className="flex-1 text-body-sm text-foreground">
          {t(
            '고친 글을 CC BY-SA 4.0으로 공개하는 데 동의합니다. 근거 없는 사실, 광고, 다른 곳의 글을 그대로 옮긴 글은 지워질 수 있습니다.'
          )}{' '}
          <Text
            onPress={() => router.push('/terms-of-service' as Href)}
            accessibilityRole="link"
            className="text-body-sm text-primary underline">
            {t('이용약관')}
          </Text>
        </Text>
      </Pressable>

      {serverError ? (
        <Text accessibilityRole="alert" variant="caption" className="text-destructive">
          {serverError}
        </Text>
      ) : null}

      <View className="flex-row justify-end gap-2">
        <Button variant="outline" className="h-11 rounded-full px-5" onPress={onCancel}>
          <Text>{t('나중에')}</Text>
        </Button>
        <Button className="h-11 rounded-full px-5" onPress={submit} disabled={!ready}>
          <Text>{save.isPending ? t('저장 중…') : t('고치러 가기')}</Text>
        </Button>
      </View>
    </View>
  );
}
