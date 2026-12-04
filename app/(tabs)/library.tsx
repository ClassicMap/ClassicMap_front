import { RepertoireList } from '@/features/library/components/repertoire-list';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonList } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { getFavoriteCount, isLibraryKind } from '@/features/library/lib/library';
import { useAuth } from '@/hooks/use-auth';
import { t, useLocale } from '@/lib/i18n';
import { useMyRepertoire } from '@/lib/query/hooks/use-recordings';
import { cn } from '@/lib/utils';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlertCircleIcon, BookmarkIcon, LogInIcon } from 'lucide-react-native';
import * as React from 'react';
import { RefreshControl, View } from 'react-native';
import { ScrollView } from '@/components/ui/scroll-view';
import { useTabHeaderInset, useTabScrollInsets } from '@/hooks/use-tab-chrome';
import { go } from '@/lib/navigation/go';

export default function LibraryScreen() {
  useLocale();
  const headerInset = useTabHeaderInset();
  const scrollInsets = useTabScrollInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string }>();
  // 사이드바 '… 더 보기'가 ?kind= 로 그 종류를 골라 연다
  const initialKind = isLibraryKind(params.kind) ? params.kind : undefined;
  const { isSignedIn, loading } = useAuth();
  const { layout } = useBreakpoint();
  const isWide = layout === 'desktop' || layout === 'wide';
  const favorites = useMyRepertoire(isSignedIn && !loading);

  // 당겨서 새로고침한 때만 도는 표시를 켠다. 다른 화면에서 레퍼토리를 바꿔 뒤에서 다시 받을 때 켜면
  // iOS 가 스피너를 보이려고 목록을 맨 위로 끌어 내렸다
  const [pulling, setPulling] = React.useState(false);
  const pullToRefresh = () => {
    setPulling(true);
    void favorites.refetch().finally(() => setPulling(false));
  };

  const container = cn('px-4 pb-16', isWide && 'mx-auto w-full max-w-[880px] px-6');

  if (!loading && !isSignedIn) {
    return (
      <View className="flex-1 bg-background" style={{ paddingTop: headerInset }}>
        <EmptyState
          icon={LogInIcon}
          title={t('로그인하면 레퍼토리를 모을 수 있어요')}
          description={t(
            '작곡가·연주자·작품·앨범·공연에서 레퍼토리에 담기를 누르면 여기에 모여요.'
          )}
          action={{ label: t('로그인'), onPress: () => router.push('/(auth)/sign-in') }}
        />
      </View>
    );
  }

  return (
    <ScrollView
      {...scrollInsets}
      className="flex-1 bg-background"
      contentContainerClassName={container}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={pullToRefresh} />}>
      <Text variant="title1" className="mt-4">
        {t('레퍼토리')}
      </Text>

      {/* 이미 받은 목록이 있으면 다시 받는 동안이나 다시 받기에 실패해도 그대로 둔다. 스켈레톤·오류로 바꾸면 목록이 새로 그려진다 */}
      {!favorites.data && (favorites.isLoading || loading) ? (
        <SkeletonList rows={6} className="mt-4" />
      ) : favorites.isError && !favorites.data ? (
        <EmptyState
          icon={AlertCircleIcon}
          tone="error"
          title={t('레퍼토리를 불러오지 못했어요')}
          description={t('연결이 잠시 끊겼을 수 있어요. 다시 시도해 주세요.')}
          action={{ label: t('다시 시도'), onPress: () => favorites.refetch() }}
        />
      ) : !favorites.data || getFavoriteCount(favorites.data) === 0 ? (
        <EmptyState
          icon={BookmarkIcon}
          title={t('아직 레퍼토리가 비어 있어요')}
          description={t(
            '작곡가·연주자·작품·앨범·공연에서 레퍼토리에 담기를 누르면 여기에 모여요.'
          )}
          action={{ label: t('비교할 수 있는 작품 보기'), onPress: () => go('/compare') }}
        />
      ) : (
        <View className="mt-4">
          <RepertoireList favorites={favorites.data} editable initialFilter={initialKind} />
        </View>
      )}
    </ScrollView>
  );
}
