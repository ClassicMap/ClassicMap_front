import { SCREEN_KIND_LABELS } from '@/features/film/lib/labels';
import { ListPlayButtons } from '@/features/player/components/list-play-buttons';
import { CUE_TABLE_COLUMNS, ScreenCueRow } from '@/features/film/components/screen-cue-row';
import { POSTER_ASPECT, ScreenPoster } from '@/features/film/components/screen-poster';
import { TmdbAttribution } from '@/features/film/components/tmdb-attribution';
import { EmptyState } from '@/components/ui/empty-state';
import { Icon } from '@/components/ui/icon';
import { Skeleton, SkeletonText } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { useStackBackButtonVisible } from '@/hooks/use-back-button';
import { t, useLocale } from '@/lib/i18n';
import { useCachedScreenTitleSummary, useScreenTitle } from '@/lib/query/hooks/use-screen';
import {
  comparePlayer,
  type PlaylistItem,
  useComparePlayer,
} from '@/lib/player/compare-player-store';
import type { ScreenCue, ScreenTitleSummary } from '@/types/models';
import { cn } from '@/lib/utils';
import { useIsFocused } from 'expo-router/react-navigation';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { AlertCircleIcon, ArrowLeftIcon, ClapperboardIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { ScrollView } from '@/components/ui/scroll-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** 작품 페이지. 포스터와 작품 정보표, 그 아래 나온 곡을 한 곡 한 줄로 */
export function FilmTitleScreen() {
  useLocale();
  const { id } = useLocalSearchParams<{ id: string }>();
  const titleId = Number(id);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const showBack = useStackBackButtonVisible();
  const { layout } = useBreakpoint();
  const wide = layout === 'desktop' || layout === 'wide';
  const validId = Number.isInteger(titleId) && titleId > 0 ? titleId : undefined;
  const { data: title, isLoading, isError, refetch, isRefetching } = useScreenTitle(validId);
  // 목록에서 온 경우 머리 부분은 이미 아는 값으로 바로 그리고, 곡 목록만 받는 동안 비워 둔다
  const cached = useCachedScreenTitleSummary(validId);
  const goBack = () => (router.canGoBack() ? router.back() : router.push('/films' as Href));
  const backButton = showBack ? (
    <Pressable
      onPress={goBack}
      accessibilityLabel={t('뒤로')}
      style={{ top: insets.top + 4 }}
      className="absolute left-2 z-raised size-11 items-center justify-center rounded-full bg-background/70">
      <Icon as={ArrowLeftIcon} size={22} className="text-foreground" />
    </Pressable>
  ) : null;

  const head = title ?? (isLoading ? cached : undefined);
  // 바로 들을 수 있는 곡들을 나온 순서대로. 한 곡을 틀면 이 목록이 재생 목록이 된다
  const listenable = React.useMemo(() => {
    const entries: { cueId: number; item: PlaylistItem }[] = [];
    for (const cue of title?.cues ?? []) {
      if (cue.pieceId === null || (cue.listen.kind !== 'sector' && cue.listen.kind !== 'piece'))
        continue;
      entries.push({
        cueId: cue.id,
        item: {
          pieceId: cue.pieceId,
          sectorId: cue.listen.kind === 'sector' ? cue.listen.sectorId : null,
          meta: {
            title: cue.partLabel ? `${cue.workTitle} · ${cue.partLabel}` : cue.workTitle,
            composer: cue.composerName,
            image: null,
            composerId: cue.composerId ?? undefined,
          },
        },
      });
    }
    return {
      items: entries.map((entry) => entry.item),
      indexOf: new Map(entries.map((entry, index) => [entry.cueId, index])),
    };
  }, [title?.cues]);

  const listName = t('『{title}』 속 클래식', { title: head?.titleKo ?? '' });

  // 장면 영상은 한 번에 한 줄만 펼친다. 재생바가 소리를 내기 시작하거나 화면을 떠나면 접어서
  // 두 소리가 겹치지 않게 한다(접으면 임베드가 없어져 YouTube 소리도 멈춘다)
  const [openClipCueId, setOpenClipCueId] = React.useState<number | null>(null);
  const playerPlaying = useComparePlayer((state) => state.playing);
  const focused = useIsFocused();
  React.useEffect(() => {
    if (playerPlaying || !focused) setOpenClipCueId(null);
  }, [playerPlaying, focused]);
  const toggleClip = React.useCallback(
    (cueId: number) => {
      if (openClipCueId === cueId) {
        setOpenClipCueId(null);
        return;
      }
      // 재생바를 멈추고, 받는 중인 연주가 뒤늦게 재생되지 않게 한다
      comparePlayer.silence();
      setOpenClipCueId(cueId);
    },
    [openClipCueId]
  );

  if (isLoading && !head) {
    return (
      <View className="flex-1 bg-background">
        {backButton}
        <FilmTitleSkeleton wide={wide} />
      </View>
    );
  }

  if (!head) {
    return (
      <View className="flex-1 bg-background" style={{ paddingTop: insets.top + 56 }}>
        {backButton}
        {isError ? (
          <EmptyState
            icon={AlertCircleIcon}
            tone="error"
            title={t('작품을 불러오지 못했어요')}
            description={t('연결이 잠시 끊겼을 수 있어요. 다시 시도해 주세요.')}
            action={{ label: t('다시 시도'), onPress: () => void refetch() }}
          />
        ) : (
          <EmptyState
            icon={ClapperboardIcon}
            title={t('찾는 작품이 없어요')}
            description={t('목록에서 다른 작품을 골라 주세요.')}
            action={{
              label: t('영화 속 클래식 보기'),
              onPress: () => router.push('/films' as Href),
            }}
          />
        )}
      </View>
    );
  }

  const cues: ScreenCue[] = title?.cues ?? [];
  const posterWidth = wide ? 168 : 112;
  const usesKmdb = cues.some((cue) => cue.evidence.some((item) => item.url.includes('kmdb.or.kr')));
  const comparable = cues.filter(
    (cue) => cue.listen.kind === 'sector' || cue.listen.kind === 'piece'
  ).length;
  const hasSceneClip = cues.some((cue) => cue.officialClip?.match === 'scene');

  return (
    <View className="flex-1 bg-background">
      {backButton}
      <ScrollView
        className="flex-1"
        refreshControl={
          <RefreshControl
            refreshing={isRefetching && !isLoading}
            onRefresh={() => void refetch()}
          />
        }
        contentContainerClassName="pb-24">
        <View style={{ height: insets.top + 60 }} />
        <View className={cn('px-4', wide && 'mx-auto w-full max-w-[880px] px-6')}>
          <View className={cn('flex-row gap-4', wide ? 'items-start gap-6' : 'items-end')}>
            <ScreenPoster title={head.titleKo} posterPath={head.posterPath} width={posterWidth} />
            <View className="min-w-0 flex-1 gap-3">
              <View>
                <Text variant="caption">{t(SCREEN_KIND_LABELS[head.kind])}</Text>
                <Text className="mt-1 text-title-2 font-bold text-foreground">{head.titleKo}</Text>
              </View>
              {/* 넓은 화면은 포스터 옆에 정보표를 둔다 */}
              {wide ? (
                <TitleFacts
                  head={head}
                  cueCount={title ? cues.length : head.cueCount}
                  comparable={title ? comparable : null}
                />
              ) : null}
            </View>
          </View>
          {wide ? null : (
            <TitleFacts
              head={head}
              cueCount={title ? cues.length : head.cueCount}
              comparable={title ? comparable : null}
              className="mt-5"
            />
          )}

          <Text variant="headline" className="mb-3 mt-9">
            {t('나온 클래식 {count}곡', { count: title ? cues.length : head.cueCount })}
          </Text>
          <ListPlayButtons items={listenable.items} name={listName} className="mb-2" />
          {title ? (
            <View>
              {wide ? <CueTableHeader /> : null}
              {cues.map((cue) => (
                <ScreenCueRow
                  key={cue.id}
                  cue={cue}
                  wide={wide}
                  clipOpen={openClipCueId === cue.id}
                  onToggleClip={() => toggleClip(cue.id)}
                  playlist={
                    listenable.indexOf.has(cue.id)
                      ? {
                          items: listenable.items,
                          index: listenable.indexOf.get(cue.id) ?? 0,
                          name: listName,
                        }
                      : undefined
                  }
                />
              ))}
            </View>
          ) : (
            <CueRowsSkeleton count={Math.min(head.cueCount, 4)} />
          )}

          <View className="mt-10 gap-2">
            {comparable > 0 ? (
              <Text variant="micro">{t('비교 연주는 영화에 쓰인 녹음과 다를 수 있어요.')}</Text>
            ) : null}
            {usesKmdb ? (
              <Text variant="micro">{t('곡 정보 일부는 한국영상자료원 KMDb를 참고했어요.')}</Text>
            ) : null}
            {hasSceneClip ? (
              <Text variant="micro">
                {t(
                  '장면 영상은 권리자가 YouTube에 올린 공식 클립이에요. 누르면 이 자리에서 재생돼요.'
                )}
              </Text>
            ) : null}
          </View>
          {head.posterPath ? <TmdbAttribution className="mt-6" /> : null}
        </View>
      </ScrollView>
    </View>
  );
}

/** 작품 정보표: 원제 · 종류 · 연도 · 크레딧 · 나온 곡 수 */
function TitleFacts({
  head,
  cueCount,
  comparable,
  className,
}: {
  head: ScreenTitleSummary;
  cueCount: number;
  /** 비교로 들을 수 있는 곡 수. 상세를 받기 전이면 null */
  comparable: number | null;
  className?: string;
}) {
  useLocale();
  const rows: { label: string; value: string }[] = [];
  if (head.titleOriginal && head.titleOriginal !== head.titleKo) {
    rows.push({ label: t('facts::원제'), value: head.titleOriginal });
  }
  if (head.releaseYear) {
    rows.push({
      label: head.kind === 'SERIES' ? t('facts::방영') : t('facts::개봉'),
      value: String(head.releaseYear),
    });
  }
  if (head.creditLine) rows.push({ label: t('facts::크레딧'), value: head.creditLine });
  rows.push({
    label: t('facts::나온 클래식'),
    value:
      comparable !== null && comparable > 0
        ? t('{count}곡 · 비교로 들을 수 있는 곡 {comparable}', { count: cueCount, comparable })
        : t('film::{count}곡', { count: cueCount }),
  });
  return (
    <View className={cn('gap-1.5', className)}>
      {rows.map((row) => (
        <View key={row.label} className="flex-row gap-3">
          <Text variant="bodySm" className="w-20 text-foreground-subtle">
            {row.label}
          </Text>
          <Text variant="bodySm" className="min-w-0 flex-1 text-foreground">
            {row.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** 넓은 화면 곡 표의 머리줄. 칸 너비는 곡 줄과 같다 */
function CueTableHeader() {
  useLocale();
  return (
    <View className="flex-row gap-4 border-b border-border-strong pb-2 pt-3">
      <Text variant="micro" style={{ width: CUE_TABLE_COLUMNS.when }} className="font-semibold">
        {t('cue::회·때')}
      </Text>
      <Text variant="micro" style={{ flex: CUE_TABLE_COLUMNS.work }} className="font-semibold">
        {t('cue::곡 · 쓰임')}
      </Text>
      <Text variant="micro" style={{ flex: CUE_TABLE_COLUMNS.scene }} className="font-semibold">
        {t('cue::장면')}
      </Text>
    </View>
  );
}

/** 작품 페이지 모양 그대로의 자리. 포스터와 정보표 → 곡 줄 */
function FilmTitleSkeleton({ wide }: { wide: boolean }) {
  useLocale();
  const insets = useSafeAreaInsets();
  const posterWidth = wide ? 168 : 112;
  return (
    <View className="flex-1">
      <View style={{ height: insets.top + 60 }} />
      <View className={cn('px-4', wide && 'mx-auto w-full max-w-[880px] px-6')}>
        <View className="flex-row items-end gap-4">
          <Skeleton
            style={{ width: posterWidth, height: Math.round(posterWidth * POSTER_ASPECT) }}
          />
          <View className="flex-1 gap-2.5 pb-1">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
          </View>
        </View>
        <Skeleton className="mb-3 mt-9 h-5 w-32" />
        <CueRowsSkeleton count={wide ? 4 : 3} />
      </View>
    </View>
  );
}

/** 곡 줄 자리. 쓰임 줄·곡 이름 → 장면 글 → 듣기 버튼 */
function CueRowsSkeleton({ count }: { count: number }) {
  useLocale();
  return (
    <View>
      {Array.from({ length: Math.max(count, 1) }, (_, index) => (
        <View key={index} className="gap-2.5 border-b border-border py-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-4 w-3/5" />
          <SkeletonText lines={2} />
          <Skeleton className="h-9 w-48 rounded-full" />
        </View>
      ))}
    </View>
  );
}
