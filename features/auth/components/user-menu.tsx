import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Text } from '@/components/ui/text';
import { useAuth, useUser } from '@clerk/clerk-expo';
import { type Href, useRouter } from 'expo-router';
import { LogInIcon, LogOutIcon, UserIcon } from 'lucide-react-native';
import * as React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Alert } from '@/lib/utils/alert';
import { getImageUrl } from '@/lib/utils/image';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useBreakpoint } from '@/hooks/use-breakpoint';

export function UserMenu({ iconColor }: { iconColor?: string } = {}) {
  // 손가락으로 누르는 화면(앱, 1024 미만 웹의 머리 줄)은 44, 넓은 웹 상단 메뉴는 32
  const touch = useBreakpoint().density === 'comfortable';
  useLocale();
  const { user } = useUser();
  const { signOut, isSignedIn } = useAuth();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  function onLogin() {
    router.push('/(auth)/sign-in');
  }

  async function onSignOut() {
    try {
      setIsSigningOut(true);
      setOpen(false);
      await signOut();
      // 로그아웃 성공 - 조용히 처리 (페이지 전환이 피드백 역할)
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : t('알 수 없는 오류');
      Alert.alert(t('로그아웃 실패'), message, [{ text: t('확인'), style: 'default' }]);
    } finally {
      setIsSigningOut(false);
    }
  }

  function onOpenMyPage() {
    setOpen(false);
    router.push('/my-page' as Href);
  }

  if (!isSignedIn) {
    return (
      <Button
        variant="ghost"
        size="icon"
        className={cn(touch ? 'size-11' : 'size-8', 'rounded-full')}
        accessibilityLabel={t('로그인')}
        onPress={onLogin}>
        <Icon as={LogInIcon} color={iconColor} className="size-5" />
      </Button>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className={cn(touch ? 'size-11' : 'size-8', 'rounded-full')}
            accessibilityLabel={t('내 계정 메뉴')}
          />
        }>
        <UserAvatar iconColor={iconColor} />
      </PopoverTrigger>
      <PopoverContent align="end" side="bottom" className="w-80 p-0">
        <View className="gap-3 border-b border-border p-3">
          <View className="flex-row items-center gap-3">
            <UserAvatar className="size-10" />
            <View className="flex-1">
              <Text className="font-medium leading-5">
                {user?.fullName || user?.emailAddresses[0]?.emailAddress}
              </Text>
              {user?.fullName?.length ? (
                <Text className="text-sm font-normal leading-4 text-muted-foreground">
                  {user?.username || user?.emailAddresses[0]?.emailAddress}
                </Text>
              ) : null}
            </View>
          </View>
          <View className="flex-row flex-wrap gap-3 py-0.5">
            <Button variant="outline" size="sm" onPress={onOpenMyPage} disabled={isSigningOut}>
              <Icon as={UserIcon} className="size-4" />
              <Text>{t('마이페이지')}</Text>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onPress={onSignOut}
              disabled={isSigningOut}>
              {isSigningOut ? (
                <ActivityIndicator size="small" />
              ) : (
                <Icon as={LogOutIcon} className="size-4" />
              )}
              <Text>{isSigningOut ? t('로그아웃 중...') : t('로그아웃')}</Text>
            </Button>
          </View>
        </View>
      </PopoverContent>
    </Popover>
  );
}

function UserAvatar(
  props: Omit<React.ComponentProps<typeof Avatar>, 'alt'> & { iconColor?: string }
) {
  const { locale } = useLocale();
  const { user } = useUser();
  const { iconColor, ...avatarProps } = props;

  const { initials, imageSource, userName } = React.useMemo(() => {
    const userName = user?.fullName || user?.emailAddresses[0]?.emailAddress || 'Unknown';
    const initials = userName
      .split(' ')
      .map((name) => name[0])
      .join('');

    const imageSource = user?.imageUrl ? { uri: getImageUrl(user.imageUrl) } : undefined;
    return { initials, imageSource, userName };
  }, [user?.imageUrl, user?.fullName, user?.emailAddresses[0]?.emailAddress, locale]);

  return (
    <Avatar alt={`${userName}'s avatar`} {...avatarProps}>
      <AvatarImage source={imageSource} />
      <AvatarFallback>
        <Text style={iconColor ? { color: iconColor } : undefined}>{initials}</Text>
      </AvatarFallback>
    </Avatar>
  );
}
