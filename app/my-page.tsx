import { RepertoireList } from '@/features/library/components/repertoire-list';
import {
  ProfileAvatar,
  RatingGrid,
  ratingStats,
  type RatingSortKey,
  StatTile,
} from '@/features/profile/components/profile-parts';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { getFavoriteCount } from '@/features/library/lib/library';
import { useAuth } from '@/hooks/use-auth';
import { useMyFavorites, useMyRatings, useProfileVisibility } from '@/lib/query/hooks/use-my-page';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Alert } from '@/lib/utils/alert';
import { useAuth as useClerkAuth, useUser } from '@clerk/clerk-expo';
import { type Href, Redirect, useRouter } from 'expo-router';
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  BookmarkIcon,
  ChevronRightIcon,
  CircleHelpIcon,
  EyeIcon,
  LogOutIcon,
  SettingsIcon,
  StarIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { useStackBackButtonVisible } from '@/hooks/use-back-button';
import { Pressable, RefreshControl, View } from 'react-native';
import { ScrollView } from '@/components/ui/scroll-view';
import { go, goBackOr } from '@/lib/navigation/go';

type Tab = 'ratings' | 'repertoire';

/** 마이페이지 (3차 시안): 왼쪽은 누구인가와 얼마나 들었나, 오른쪽은 평가한 공연과 레퍼토리 */
export default function MyPageScreen() {
  useLocale();
  const router = useRouter();
  const showBack = useStackBackButtonVisible();
  const { user } = useUser();
  const { signOut } = useClerkAuth();
  const { profile: authProfile, loading: authLoading, isSignedIn } = useAuth();
  const { layout } = useBreakpoint();
  const wide = layout === 'desktop' || layout === 'wide';
  const [tab, setTab] = React.useState<Tab>('ratings');
  const [sort, setSort] = React.useState<RatingSortKey>('recent');
  const [leaving, setLeaving] = React.useState(false);

  const enabled = isSignedIn && !authLoading;
  const ratingsQuery = useMyRatings(enabled);
  const favoritesQuery = useMyFavorites(enabled);
  const visibilityQuery = useProfileVisibility(enabled);

  if (!authLoading && !isSignedIn) {
    // 스스로 로그아웃하고 홈으로 보내는 중이면 로그인 화면으로 돌리지 않는다. SDK 58 은 이동을 커밋 뒤로 미뤄서
    // 홈으로 가기와 이 Redirect 가 함께 큐에 들어가, 홈으로 간 뒤 탭 묶음이 로그인 화면으로 바뀌었다
    return leaving ? null : <Redirect href="/(auth)/sign-in" />;
  }

  const ratings = ratingsQuery.data ?? [];
  const favorites = favoritesQuery.data;
  const stats = ratingStats(ratings);
  const favoriteCount = favorites ? getFavoriteCount(favorites) : 0;
  const email = user?.emailAddresses[0]?.emailAddress;
  const visibility = visibilityQuery.data;
  const displayName = visibility?.displayName || user?.fullName || email || t('사용자');
  const avatarUrl = visibility?.avatarUrl || user?.imageUrl;

  const refreshing =
    ratingsQuery.isRefetching || favoritesQuery.isRefetching || visibilityQuery.isRefetching;
  const refresh = () => {
    void ratingsQuery.refetch();
    void favoritesQuery.refetch();
    void visibilityQuery.refetch();
  };

  const confirmSignOut = () =>
    Alert.alert(t('로그아웃할까요?'), t('레퍼토리와 별점은 계정에 남아 있어요.'), [
      { text: t('취소'), style: 'cancel' },
      {
        text: t('로그아웃'),
        style: 'destructive',
        onPress: async () => {
          setLeaving(true);
          try {
            await signOut();
          } catch {
            // 로그아웃이 안 됐으면 이 화면에 그대로 남는다(빈 화면이 되지 않게 되돌린다)
            setLeaving(false);
            Alert.alert(
              t('로그아웃 실패'),
              t('로그아웃하지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
            );
            return;
          }
          go('/home', { web: 'replace' });
        },
      },
    ]);

  const openPublicProfile = authProfile?.id
    ? () => router.push(`/users/${authProfile.id}` as Href)
    : undefined;

  const identity = (
    <View className={cn(wide ? 'gap-5' : 'flex-row items-center gap-4')}>
      <ProfileAvatar name={displayName} uri={avatarUrl} size={wide ? 112 : 64} />
      <View className={cn('min-w-0', !wide && 'flex-1')}>
        <Text
          numberOfLines={1}
          className={cn(
            'font-bold text-foreground',
            wide ? 'text-[28px] leading-9' : 'text-title-3'
          )}>
          {displayName}
        </Text>
        {email ? (
          <Text variant="caption" numberOfLines={1} className="mt-1">
            {email}
          </Text>
        ) : null}
        {wide && visibility?.bio ? (
          <Text variant="bodySm" className="mt-3 text-foreground-muted">
            {visibility.bio}
          </Text>
        ) : null}
      </View>
    </View>
  );

  const statTiles = ratingsQuery.isLoading ? (
    <Skeleton className="h-[72px] w-full rounded-lg" />
  ) : (
    <View className={cn('gap-2', wide ? 'flex-row flex-wrap' : 'flex-row')}>
      <View className={wide ? 'w-[48%] grow' : 'flex-1'}>
        <StatTile value={String(stats.count)} label={t('평가한 공연')} />
      </View>
      <View className={wide ? 'w-[48%] grow' : 'flex-1'}>
        <StatTile
          value={stats.count > 0 ? stats.average.toFixed(1) : '–'}
          label={t('평균 별점')}
          accent
        />
      </View>
      <View className={wide ? 'w-[48%] grow' : 'flex-1'}>
        <StatTile value={String(favoriteCount)} label={t('레퍼토리')} />
      </View>
      {wide ? (
        <View className="w-[48%] grow">
          <StatTile value={String(stats.fiveStars)} label={t('별점 5점 공연')} />
        </View>
      ) : null}
    </View>
  );

  const tabs = (
    <View className="flex-row gap-7 border-b border-border" accessibilityRole="tablist">
      {(
        [
          { key: 'ratings', label: t('평가한 공연'), count: stats.count },
          { key: 'repertoire', label: t('레퍼토리'), count: favoriteCount },
        ] as const
      ).map((item) => (
        <Pressable
          key={item.key}
          onPress={() => setTab(item.key)}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === item.key }}
          className={cn(
            '-mb-px h-11 flex-row items-center gap-1.5 border-b-2',
            tab === item.key ? 'border-primary' : 'border-transparent'
          )}>
          <Text
            className={cn(
              'text-body font-semibold',
              tab === item.key ? 'text-foreground' : 'text-foreground-muted'
            )}>
            {item.label}
          </Text>
          <Text variant="caption" className="tabular-nums">
            {item.count}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const content =
    tab === 'ratings' ? (
      ratingsQuery.isLoading ? (
        <View className="mt-5 flex-row gap-4">
          {Array.from({ length: wide ? 5 : 3 }, (_, index) => (
            <Skeleton key={index} className="aspect-[3/4] flex-1 rounded-lg" />
          ))}
        </View>
      ) : ratingsQuery.isError ? (
        <EmptyState
          compact
          icon={AlertCircleIcon}
          tone="error"
          title={t('평가한 공연을 불러오지 못했어요')}
          description={t('연결이 잠시 끊겼을 수 있어요. 다시 시도해 주세요.')}
          action={{ label: t('다시 시도'), onPress: () => ratingsQuery.refetch() }}
        />
      ) : ratings.length === 0 ? (
        <EmptyState
          compact
          icon={StarIcon}
          title={t('아직 평가한 공연이 없어요')}
          description={t('다녀온 공연의 상세 화면에서 별점을 남기면 여기에 모여요.')}
          action={{ label: t('공연 보러 가기'), onPress: () => go('/concerts') }}
        />
      ) : (
        <View className="mt-5">
          <RatingGrid
            ratings={ratings}
            sortKey={sort}
            onSortChange={setSort}
            minItemWidth={wide ? 150 : 100}
            onOpen={(concertId) => router.push(`/concert/${concertId}` as Href)}
          />
        </View>
      )
    ) : favoritesQuery.isLoading ? (
      <Skeleton className="mt-5 h-40 w-full rounded-lg" />
    ) : favoritesQuery.isError ? (
      <EmptyState
        compact
        icon={AlertCircleIcon}
        tone="error"
        title={t('레퍼토리를 불러오지 못했어요')}
        description={t('연결이 잠시 끊겼을 수 있어요. 다시 시도해 주세요.')}
        action={{ label: t('다시 시도'), onPress: () => favoritesQuery.refetch() }}
      />
    ) : !favorites || favoriteCount === 0 ? (
      <EmptyState
        compact
        icon={BookmarkIcon}
        title={t('아직 레퍼토리가 비어 있어요')}
        description={t('작곡가·연주자·작품·공연에서 레퍼토리에 담기를 누르면 여기에 모여요.')}
        action={{
          label: t('비교할 수 있는 작품 보기'),
          onPress: () => go('/compare'),
        }}
      />
    ) : (
      <View className="mt-5">
        <RepertoireList favorites={favorites} editable />
      </View>
    );

  return (
    <View className="flex-1 bg-background web:bg-surface-1">
      <ScrollView
        className="flex-1"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        contentContainerClassName={cn('pb-24', wide ? 'px-7 pt-3' : 'px-4')}>
        {!wide ? (
          <View className="mt-12 flex-row items-center justify-between">
            {showBack ? (
              <Pressable
                onPress={() => goBackOr('/home')}
                accessibilityLabel={t('뒤로')}
                className="size-11 items-center justify-center rounded-full bg-surface-2">
                <Icon as={ArrowLeftIcon} size={20} className="text-foreground" />
              </Pressable>
            ) : (
              // 제목이 가운데에 오게 단추 자리를 비워 둔다
              <View className="size-11" />
            )}
            <Text variant="headline">{t('마이페이지')}</Text>
            <Pressable
              onPress={() => router.push('/settings' as Href)}
              accessibilityLabel={t('설정')}
              className="size-11 items-center justify-center rounded-full bg-surface-2">
              <Icon as={SettingsIcon} size={19} className="text-foreground" />
            </Pressable>
          </View>
        ) : null}

        <View className={cn(wide ? 'flex-row gap-11' : 'mt-5 gap-4')}>
          <View className={cn(wide ? 'w-[300px] gap-5' : 'gap-4')}>
            {identity}
            {wide ? (
              <View className="flex-row gap-2">
                {openPublicProfile ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-full"
                    onPress={openPublicProfile}>
                    <Icon as={EyeIcon} size={14} className="text-foreground" />
                    <Text>{t('공개 프로필 보기')}</Text>
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  onPress={() => router.push('/settings' as Href)}>
                  <Icon as={SettingsIcon} size={14} className="text-foreground" />
                  <Text>{t('설정')}</Text>
                </Button>
              </View>
            ) : null}
            {statTiles}
            {!wide && openPublicProfile ? (
              <Button variant="outline" className="h-11 rounded-full" onPress={openPublicProfile}>
                <Icon as={EyeIcon} size={15} className="text-foreground" />
                <Text>{t('공개 프로필 보기')}</Text>
              </Button>
            ) : null}
            {wide ? (
              <View className="-mx-2.5 border-t border-border pt-3">
                <MenuRow
                  icon={CircleHelpIcon}
                  label={t('도움말')}
                  onPress={() => router.push('/help' as Href)}
                  chevron
                />
                <MenuRow icon={LogOutIcon} label={t('로그아웃')} onPress={confirmSignOut} />
              </View>
            ) : null}
          </View>

          <View className="min-w-0 flex-1">
            {tabs}
            {content}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function MenuRow({
  icon,
  label,
  onPress,
  chevron = false,
}: {
  icon: typeof LogOutIcon;
  label: string;
  onPress: () => void;
  chevron?: boolean;
}) {
  useLocale();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="native:active:bg-surface-2 h-11 flex-row items-center gap-3 rounded-md px-2.5 web:hover:bg-surface-2">
      <Icon as={icon} size={18} className="text-foreground-muted" />
      <Text className="flex-1 text-body-sm text-foreground">{label}</Text>
      {chevron ? <Icon as={ChevronRightIcon} size={16} className="text-foreground-faint" /> : null}
    </Pressable>
  );
}
