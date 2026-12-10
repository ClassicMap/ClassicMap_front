import { ScrollShelf } from '@/components/shared/shelf';
import { gridCellStyle, gridRowStyle, gridVisibleWidth } from '@/lib/layout/grid-cells';
import { shortTitleMeta, titleMeta } from '@/features/film/lib/labels';
import { POSTER_ASPECT, ScreenPoster } from '@/features/film/components/screen-poster';
import { ScreenWorksList } from '@/features/film/components/screen-works-list';
import { TmdbAttribution } from '@/features/film/components/tmdb-attribution';
import { SELECTED_SHADOW } from '@/features/compare/components/switch-mode-toggle';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { useStackBackButtonVisible } from '@/hooks/use-back-button';
import { useDebounce } from '@/hooks/use-debounce';
import { msg, t, useLocale } from '@/lib/i18n';
import {
  useFeaturedScreenCues,
  usePrefetchScreenTitle,
  useScreenTitles,
  useScreenTitleSearch,
} from '@/lib/query/hooks/use-screen';
import type { FeaturedScreenCue, ScreenTitleKind, ScreenTitleSummary } from '@/types/models';
import { cn } from '@/lib/utils';
import { type Href, useRouter } from 'expo-router';
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  ClapperboardIcon,
  SearchIcon,
  XIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, TextInput, useWindowDimensions, View } from 'react-native';
import { ScrollView } from '@/components/ui/scroll-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { go, goBackOr } from '@/lib/navigation/go';

type KindFilter = ScreenTitleKind | 'all';
/** 작품에서 찾기(포스터 목록) · 곡에서 찾기(작곡가별 곡 목록) */
type BrowseView = 'titles' | 'works';

const VIEW_OPTIONS: { value: BrowseView; label: string }[] = [
  { value: 'titles', label: msg('film::작품') },
  { value: 'works', label: msg('film::곡') },
];

const KIND_CHIPS: { key: KindFilter; label: string }[] = [
  { key: 'all', label: msg('전체') },
  { key: 'MOVIE', label: msg('chip::영화') },
  { key: 'SERIES', label: msg('chip::드라마·시리즈') },
  { key: 'ANIME', label: msg('chip::애니') },
];

const MAX_CONTENT_WIDTH = 880;
/** '그 대목 바로 듣기' 카드. 곡 이름이 두 줄까지 들어가게 넓게 둔다 */
const FEATURED_WIDTH = 296;
const FEATURED_POSTER = 64;
const GRID_GAP = 12;

/** 영화 속 클래식 모아 보기. 포스터 목록(작품)과 작곡가별 곡 목록(곡)을 오간다 */
export function FilmsScreen() {
  useLocale();
  const insets = useSafeAreaInsets();
  const showBack = useStackBackButtonVisible();
  const { layout } = useBreakpoint();
  const wide = layout === 'desktop' || layout === 'wide';
  const { width: windowWidth } = useWindowDimensions();
  // 열 수는 격자가 실제로 받은 폭으로 정한다(대기열을 열면 창 폭보다 본문이 좁다). 재기 전에는 창 폭으로 어림한다
  const [measured, setMeasured] = React.useState(0);
  const contentWidth =
    gridVisibleWidth(measured, GRID_GAP) ||
    Math.min(windowWidth, MAX_CONTENT_WIDTH) - (wide ? 48 : 32);
  const columns = contentWidth >= 720 ? 5 : contentWidth >= 520 ? 4 : 3;
  const posterWidth = Math.floor((contentWidth - GRID_GAP * (columns - 1)) / columns);

  const [query, setQuery] = React.useState('');
  const [kind, setKind] = React.useState<KindFilter>('all');
  const [view, setView] = React.useState<BrowseView>('titles');
  const debounced = useDebounce(query, 300).trim();
  const titles = useScreenTitles(kind);
  const search = useScreenTitleSearch(debounced, kind);
  const featured = useFeaturedScreenCues();

  const searching = debounced.length > 0;
  // 검색 결과는 늘 작품이다(곡·작곡가 이름으로도 찾는다)
  const showWorks = view === 'works' && !searching;
  const listed = titles.data?.pages.flatMap((page) => page.items) ?? [];
  const found = search.data?.pages.flatMap((page) => page.items) ?? [];
  const items = searching ? found : listed;
  const paging = searching ? search : titles;
  const loading = searching ? search.isLoading : titles.isLoading;
  const failed = searching ? search.isError : titles.isError;

  return (
    <ScrollView
      className="flex-1 bg-background"
      keyboardShouldPersistTaps="handled"
      contentContainerClassName={cn('px-4 pb-24', wide && 'mx-auto w-full max-w-[880px] px-6')}>
      {showBack ? (
        <Pressable
          onPress={() => goBackOr('/search')}
          accessibilityLabel={t('뒤로')}
          style={{ marginTop: insets.top + 4 }}
          className="mb-1 size-11 items-center justify-center">
          <Icon as={ArrowLeftIcon} size={22} className="text-foreground" />
        </Pressable>
      ) : (
        <View style={{ height: insets.top + 12 }} />
      )}

      <Text variant="title1">{t('영화 속 클래식')}</Text>
      <Text variant="bodySm" className="mt-1 text-foreground-muted">
        {t('영화·드라마·애니에서 들은 그 곡을 찾고, 나온 대목을 여러 연주로 들어 봐요.')}
      </Text>

      <View className="mt-5 h-11 flex-row items-center gap-2.5 rounded-full border border-border-strong bg-surface-2 px-4">
        <Icon as={SearchIcon} size={18} className="text-foreground-subtle" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('작품 제목이나 곡 이름')}
          placeholderTextColor="hsl(33 6% 46%)"
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel={t('영화·드라마 검색어')}
          className="flex-1 text-base text-foreground web:outline-none"
        />
        {query ? (
          <Pressable
            accessibilityLabel={t('검색어 지우기')}
            hitSlop={10}
            onPress={() => setQuery('')}>
            <Icon as={XIcon} size={16} className="text-foreground-subtle" />
          </Pressable>
        ) : null}
      </View>

      {searching ? null : (
        <View className="mt-3 flex-row items-center gap-3">
          <ViewToggle value={view} onChange={setView} />
          {showWorks ? (
            <Text variant="caption" className="min-w-0 flex-1">
              {t('작곡가별로 영화에 나온 곡을 모았어요.')}
            </Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="flex-1"
              contentContainerClassName="gap-2">
              {KIND_CHIPS.map((chip) => (
                <Chip
                  key={chip.key}
                  label={t(chip.label)}
                  selected={kind === chip.key}
                  onPress={() => setKind(chip.key)}
                />
              ))}
            </ScrollView>
          )}
        </View>
      )}

      {showWorks ? (
        <View className="mt-7">
          <ScreenWorksList />
        </View>
      ) : null}

      {!showWorks && !searching && kind === 'all' && featured.isLoading ? (
        <View className="mt-7 gap-3">
          <View className="gap-1.5">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-3 w-56" />
          </View>
          <View className="flex-row gap-3 overflow-hidden">
            {Array.from({ length: 4 }, (_, index) => (
              <View
                key={index}
                style={{ width: FEATURED_WIDTH }}
                className="flex-row gap-3 rounded-lg bg-surface-2 p-2.5">
                <Skeleton
                  style={{
                    width: FEATURED_POSTER,
                    height: Math.round(FEATURED_POSTER * POSTER_ASPECT),
                  }}
                />
                <View className="flex-1 justify-center gap-2">
                  <Skeleton className="h-3.5 w-4/5" />
                  <Skeleton className="h-3 w-3/5" />
                  <Skeleton className="h-3 w-2/5" />
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {!showWorks && !searching && kind === 'all' && (featured.data?.length ?? 0) > 0 ? (
        <View className="mt-7 gap-3">
          <View>
            <Text variant="headline">{t('그 대목 바로 듣기')}</Text>
            <Text variant="caption" className="mt-0.5">
              {t('영화에 나온 대목을 그대로 비교할 수 있어요.')}
            </Text>
          </View>
          <ScrollShelf gap={12} snapItemWidth={FEATURED_WIDTH}>
            {(featured.data ?? []).map((cue) => (
              <FeaturedCueCard key={cue.cueId} cue={cue} />
            ))}
          </ScrollShelf>
        </View>
      ) : null}

      {showWorks ? null : (
        <View className="mt-7">
          <Text variant="headline" className="mb-3">
            {searching ? t('“{query}” 검색 결과', { query: debounced }) : t('film::작품')}
          </Text>
          {loading ? (
            <View
              className="flex-row flex-wrap"
              style={gridRowStyle(GRID_GAP, 18)}
              onLayout={(event) => setMeasured(event.nativeEvent.layout.width)}>
              {Array.from({ length: columns * 2 }, (_, index) => (
                <View key={index} style={gridCellStyle(columns, GRID_GAP)} className="gap-1.5">
                  <Skeleton
                    style={{ width: posterWidth, height: Math.round(posterWidth * POSTER_ASPECT) }}
                  />
                  <Skeleton className="mt-0.5 h-3.5 w-4/5" />
                  <Skeleton className="h-3 w-1/2" />
                </View>
              ))}
            </View>
          ) : failed ? (
            <EmptyState
              icon={AlertCircleIcon}
              tone="error"
              compact
              title={t('작품을 불러오지 못했어요')}
              description={t('연결이 잠시 끊겼을 수 있어요. 다시 시도해 주세요.')}
              action={{
                label: t('다시 시도'),
                onPress: () => void (searching ? search.refetch() : titles.refetch()),
              }}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={ClapperboardIcon}
              compact
              title={
                searching
                  ? t('“{query}”가 나온 작품을 아직 못 찾았어요', { query: debounced })
                  : t('아직 정리한 작품이 없어요')
              }
              description={
                searching
                  ? t('다른 제목이나 곡 이름으로 찾아보세요.')
                  : t('근거를 확인한 작품부터 하나씩 채우고 있어요.')
              }
            />
          ) : (
            <View
              className="flex-row flex-wrap"
              style={gridRowStyle(GRID_GAP, 18)}
              onLayout={(event) => setMeasured(event.nativeEvent.layout.width)}>
              {items.map((item) => (
                <View key={item.id} style={gridCellStyle(columns, GRID_GAP)}>
                  <TitleTile item={item} width={posterWidth} />
                </View>
              ))}
            </View>
          )}
          {paging.hasNextPage ? (
            <Button
              variant="outline"
              className="mt-6 h-11 self-center rounded-full px-6"
              disabled={paging.isFetchingNextPage}
              onPress={() => void paging.fetchNextPage()}>
              <Text className="font-semibold text-foreground">
                {paging.isFetchingNextPage ? t('불러오는 중…') : t('작품 더 보기')}
              </Text>
            </Button>
          ) : null}
        </View>
      )}

      {/* 포스터 출처. 곡 목록에는 그림이 없다 */}
      {showWorks ||
      !(
        items.some((item) => item.posterPath) || featured.data?.some((cue) => cue.posterPath)
      ) ? null : (
        <TmdbAttribution className="mt-12" />
      )}
    </ScrollView>
  );
}

function ViewToggle({
  value,
  onChange,
}: {
  value: BrowseView;
  onChange: (value: BrowseView) => void;
}) {
  useLocale();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('찾는 방법')}
      className="h-9 flex-row rounded-full bg-surface-2 p-0.5">
      {VIEW_OPTIONS.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={selected ? SELECTED_SHADOW : undefined}
            className={cn(
              'h-8 items-center justify-center rounded-full px-4',
              selected && 'bg-surface-1'
            )}>
            <Text
              className={cn(
                'text-label',
                selected ? 'font-semibold text-foreground' : 'text-foreground-muted'
              )}>
              {t(option.label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function TitleTile({ item, width }: { item: ScreenTitleSummary; width: number }) {
  useLocale();
  const router = useRouter();
  const prefetch = usePrefetchScreenTitle();
  return (
    <Pressable
      onHoverIn={() => prefetch(item.id)}
      onPressIn={() => prefetch(item.id)}
      onPress={() => router.push(`/film/${item.id}` as Href)}
      accessibilityRole="link"
      accessibilityLabel={t('{title}, {meta}, 클래식 {count}곡', {
        title: item.titleKo,
        meta: titleMeta(item.kind, item.releaseYear),
        count: item.cueCount,
      })}
      style={{ width }}
      className="gap-1.5">
      <ScreenPoster title={item.titleKo} posterPath={item.posterPath} width={width} />
      <Text numberOfLines={1} className="text-label font-semibold text-foreground">
        {item.titleKo}
      </Text>
      <Text variant="micro" numberOfLines={1}>
        {shortTitleMeta(item.kind, item.releaseYear)} ·{' '}
        {t('film::{count}곡', { count: item.cueCount })}
      </Text>
    </Pressable>
  );
}

function FeaturedCueCard({ cue }: { cue: FeaturedScreenCue }) {
  useLocale();
  const open = () => {
    const params = new URLSearchParams({
      composerId: String(cue.composerId),
      pieceId: String(cue.pieceId),
      sectorId: String(cue.sectorId),
    });
    go(`/compare?${params.toString()}`);
  };
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={t('{title}에 나온 {composer} {work} 비교해 듣기', {
        title: cue.titleKo,
        composer: cue.composerName,
        work: cue.workTitle,
      })}
      style={{ width: FEATURED_WIDTH }}
      className="flex-row items-center gap-3 rounded-lg bg-surface-2 p-2.5 active:bg-surface-3 web:hover:bg-surface-3">
      <ScreenPoster title={cue.titleKo} posterPath={cue.posterPath} width={FEATURED_POSTER} />
      <View className="min-w-0 flex-1 gap-1">
        <Text variant="micro" numberOfLines={1} className="font-semibold text-primary">
          {cue.titleKo}
        </Text>
        <Text numberOfLines={2} className="text-label font-semibold text-foreground">
          {cue.partLabel ?? cue.workTitle}
        </Text>
        <Text variant="micro" numberOfLines={1}>
          {cue.partLabel ? `${cue.composerName} · ${cue.workTitle}` : cue.composerName}
        </Text>
      </View>
    </Pressable>
  );
}
