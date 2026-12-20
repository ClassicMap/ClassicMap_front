import { ConcertCard, ConcertRow, PersonCard, PieceCard } from '@/features/home/components/cards';
import { HomeSearchField } from '@/features/home/components/home-search-field';
import { ScrollShelf, ShelfHeader, ShelfRow } from '@/components/shared/shelf';
import {
  TodayComparison,
  TodaySkeleton,
  type TodayComparisonTarget,
} from '@/features/home/components/today-comparison';
import { useGenreShelves } from '@/features/compare/components/genre-browse';
import { Chip } from '@/components/ui/chip';
import { usePinnedToday } from '@/features/home/hooks/use-pinned-today';
import { GENRE_STYLES, type PieceGenre } from '@/lib/design/genre-palette';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useAppLandscape } from '@/hooks/use-app-window';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { daysLeft } from '@/features/concert/components/concert-parts';
import { pickDailyPiece } from '@/lib/data/comparison';
import { getArtistCategoryLabel } from '@/lib/design/artist-category';
import { soundOfArtistCategory } from '@/lib/data/taste-labels';
import { useTaste } from '@/hooks/use-taste';
import { useArtists } from '@/lib/query/hooks/use-artists';
import { useComparisonPieces, useGenrePieces } from '@/lib/query/hooks/use-comparison-performances';
import { useRecommendedComposers } from '@/lib/query/hooks/use-composers';
import { useFilteredConcerts } from '@/lib/query/hooks/use-concerts';
import { DEFAULT_CONCERT_FILTER, periodRange } from '@/lib/data/concert-filters';
import {
  refreshHomeRecommendations,
  useHomeRecommendations,
} from '@/lib/query/hooks/use-home-recommendations';
import { useMyFavorites } from '@/lib/query/hooks/use-my-page';
import type { Artist, Composer, Concert, TasteSound } from '@/types/models';
import { msg, t, tBoth, useLocale } from '@/lib/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { type Href, useRouter } from 'expo-router';
import { AlertCircleIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { ScrollView } from '@/components/ui/scroll-view';
import { useTabScrollInsets } from '@/hooks/use-tab-chrome';
import { go } from '@/lib/navigation/go';

const SHELF_ARTISTS = 12;
/** 폰 작품 줄은 가로로 넘겨 보므로 한 쪽보다 적게 둔다. 카드 폭은 시안 148px */
const PHONE_PIECES = 10;
const PHONE_PIECE_WIDTH = 148;
/** 폰 사람 줄: 사진 76px, 이름 칸 84px */
const PHONE_PERSON_PHOTO = 76;
const PHONE_PERSON_WIDTH = 84;
const PHONE_CONCERTS = 3;
const SHELF_COMPOSERS = 12;
const WEEK_DAYS = 7;

/**
 * 홈은 큐레이션 존: 이미지가 있는 연주자만 올린다 (1차 시안 메모).
 * 담아 둔 연주자 → 고른 소리의 S·A급 → 나머지 S·A급 → 이미지 있는 나머지 순
 */
function curateArtists(
  artists: readonly Artist[],
  favoriteIds: ReadonlySet<number>,
  sounds: readonly TasteSound[]
): Artist[] {
  const withImage = artists.filter((artist) => Boolean(artist.imageUrl));
  const rank = (artist: Artist): number => {
    if (favoriteIds.has(Number(artist.id))) return 0;
    const top = artist.tier === 'S' || artist.tier === 'A';
    const sound = soundOfArtistCategory(artist.category);
    if (top && sound && sounds.includes(sound)) return 1;
    return top ? 2 : 3;
  };
  return withImage
    .map((artist, index) => ({ artist, index }))
    .sort((a, b) => rank(a.artist) - rank(b.artist) || a.index - b.index)
    .map(({ artist }) => artist)
    .slice(0, SHELF_ARTISTS);
}

/** 고른 곡·담아 둔 작곡가 → 좋아하는 시대 작곡가 → 나머지(추천 순 그대로) */
function curateComposers(
  composers: readonly Composer[],
  favoritePeriods: readonly string[],
  preferredIds: ReadonlySet<number>
): Composer[] {
  const withImage = composers.filter((composer) => Boolean(composer.avatarUrl));
  const rank = (composer: Composer): number =>
    preferredIds.has(composer.id) ? 0 : favoritePeriods.includes(composer.period) ? 1 : 2;
  return withImage
    .map((composer, index) => ({ composer, index }))
    .sort((a, b) => rank(a.composer) - rank(b.composer) || a.index - b.index)
    .map(({ composer }) => composer)
    .slice(0, SHELF_COMPOSERS);
}

/** 이번 주 공연. 이번 주에 없으면 가장 가까운 공연으로 채운다 */
function weekConcerts(concerts: readonly Concert[]): { items: Concert[]; thisWeek: boolean } {
  const upcoming = concerts.filter((concert) => daysLeft(concert.startDate) !== null);
  const week = upcoming.filter((concert) => (daysLeft(concert.startDate) ?? WEEK_DAYS) < WEEK_DAYS);
  return week.length >= 3 ? { items: week, thisWeek: true } : { items: upcoming, thisWeek: false };
}

export function HomeScreen() {
  const { locale } = useLocale();
  const scrollInsets = useTabScrollInsets();
  const router = useRouter();
  const { layout } = useBreakpoint();
  const wide = layout === 'desktop' || layout === 'wide';
  // 가로로 놓인 앱은 오늘의 비교를 데스크톱처럼 영상·글 나란히 둔다(폭에 맞춘 16:9 가 화면을 다 덮었다)
  const landscape = useAppLandscape();
  const sideToday = wide || landscape;
  const taste = useTaste();
  const queryClient = useQueryClient();
  const favoritePeriods = taste.answers.favoritePeriods;

  const catalog = useComparisonPieces();
  const composersQuery = useRecommendedComposers();
  const artistsQuery = useArtists();
  // 공연 탭과 같은 기본 필터(클래식, 오늘 이후). 필터 없는 목록은 뮤지컬·국악이 섞여 홈에 어린이 뮤지컬이 먼저 떴다
  const concertRange = React.useMemo(() => periodRange('all'), [locale]);
  const { query: concertsQuery } = useFilteredConcerts(DEFAULT_CONCERT_FILTER, concertRange);

  const reco = useHomeRecommendations();
  // 오늘의 비교는 하루 동안 고정한다. 작품을 보고 돌아올 때마다 추천이 다시 계산돼 곡이 바뀌었다
  // 추천을 바꾸는 답만 본다(로그인하면 answers 에 온보딩 상태·기록 설정까지 실려 와서 골라 담는다)
  const {
    listeningLevel,
    sounds,
    instrument,
    favoritePeriods: periods,
    seedPieceIds,
  } = taste.answers;
  const todayContext = `${taste.signedIn ? 'user' : 'guest'}:${JSON.stringify([
    listeningLevel,
    sounds,
    instrument,
    periods,
    seedPieceIds,
  ])}`;
  const recoToday = usePinnedToday(reco.data?.today ?? null, todayContext, {
    updatedAt: reco.dataUpdatedAt,
    placeholder: reco.isPlaceholderData,
  });
  const recoShelves = React.useMemo(() => reco.data?.shelves ?? [], [reco.data, locale]);
  const favorites = useMyFavorites(taste.signedIn);

  const pieces = React.useMemo(() => catalog.data?.pages[0] ?? [], [catalog.data, locale]);
  const composers = React.useMemo(() => composersQuery.data ?? [], [composersQuery.data, locale]);

  const today = React.useMemo(() => {
    // 좋아하는 시대가 있으면 그 시대 작곡가의 작품 중에서 고른다
    const preferredIds = new Set(
      composers
        .filter((composer) => favoritePeriods.includes(composer.period))
        .map((composer) => composer.id)
    );
    const preferred = pieces.filter((piece) => preferredIds.has(piece.composerId));
    return pickDailyPiece(preferred.length > 0 ? preferred : pieces, new Date());
  }, [composers, favoritePeriods, pieces, locale]);

  // 추천이 있으면 추천의 오늘의 비교, 없으면(답을 못 읽었거나 추천이 실패하면) 예전처럼 고른다
  const todayPiece = recoToday ?? today;

  // '비교할 수 있는 작품' 줄의 장르 칩. 고르면 그 장르 첫 쪽으로 줄을 바꾼다
  const [shelfGenre, setShelfGenre] = React.useState<PieceGenre | null>(null);
  const genreQuery = useGenrePieces(shelfGenre ?? 'symphony', shelfGenre !== null);
  const allShelfPieces = React.useMemo(
    () => pieces.filter((piece) => piece.pieceId !== todayPiece?.pieceId),
    [pieces, todayPiece?.pieceId, locale]
  );
  const shelfPieces = React.useMemo(
    () => (shelfGenre ? (genreQuery.data?.pages[0] ?? []) : allShelfPieces),
    [allShelfPieces, genreQuery.data, shelfGenre, locale]
  );
  const phonePieces = React.useMemo(() => shelfPieces.slice(0, PHONE_PIECES), [shelfPieces]);
  const catalogName = shelfGenre
    ? tBoth(msg('비교할 수 있는 작품 · {genre}'), { genre: tBoth(GENRE_STYLES[shelfGenre].label) })
    : tBoth(msg('비교할 수 있는 작품'));

  const favoriteArtistIds = React.useMemo(
    () =>
      new Set(
        taste.signedIn
          ? (favorites.data?.artists ?? []).map((item) => item.artistId)
          : taste.guest.favoriteArtistIds
      ),
    [favorites.data, taste.guest.favoriteArtistIds, taste.signedIn, locale]
  );
  const preferredComposerIds = React.useMemo(() => {
    const favoriteComposers = taste.signedIn
      ? (favorites.data?.composers ?? []).map((item) => item.composerId)
      : taste.guest.favoriteComposerIds;
    const known =
      recoShelves.find((shelf) => shelf.key === 'known')?.items.map((item) => item.composerId) ??
      [];
    return new Set([...favoriteComposers, ...known]);
  }, [favorites.data, recoShelves, taste.guest.favoriteComposerIds, taste.signedIn, locale]);

  const artists = React.useMemo(
    () => curateArtists(artistsQuery.data?.pages[0] ?? [], favoriteArtistIds, taste.answers.sounds),
    [artistsQuery.data, favoriteArtistIds, taste.answers.sounds, locale]
  );
  const featuredComposers = React.useMemo(
    () => curateComposers(composers, favoritePeriods, preferredComposerIds),
    [composers, favoritePeriods, preferredComposerIds, locale]
  );
  const concerts = React.useMemo(
    () => weekConcerts(concertsQuery.data?.pages[0] ?? []),
    [concertsQuery.data, locale]
  );

  const refreshing =
    catalog.isRefetching ||
    reco.isRefetching ||
    composersQuery.isRefetching ||
    artistsQuery.isRefetching ||
    concertsQuery.isRefetching;
  const refresh = () => {
    void catalog.refetch();
    void refreshHomeRecommendations(queryClient);
    void composersQuery.refetch();
    void artistsQuery.refetch();
    void concertsQuery.refetch();
  };

  const openPiece = (target: { composerId: number; pieceId: number; sectorId?: number | null }) => {
    const params = new URLSearchParams({
      composerId: String(target.composerId),
      pieceId: String(target.pieceId),
    });
    if (target.sectorId) params.append('sectorId', String(target.sectorId));
    go(`/compare?${params.toString()}`);
  };
  const openToday = (target: TodayComparisonTarget) => openPiece(target);

  const genreShelves = useGenreShelves();

  const gap = wide ? 20 : 12;
  // 좁은 화면의 장르 칩은 손가락으로 누르는 높이(44)
  const chipClass = wide ? undefined : 'h-11 px-4';

  const todaySection =
    catalog.isLoading || (reco.isLoading && !recoToday) || recoToday === undefined ? (
      <TodaySkeleton wide={sideToday} />
    ) : catalog.isError ? (
      <View className="rounded-xl border border-border">
        <EmptyState
          compact
          icon={AlertCircleIcon}
          tone="error"
          title={t('비교할 작품을 불러오지 못했습니다')}
          description={t('연결이 잠시 끊겼을 수 있습니다. 다시 시도해 주세요.')}
          action={{ label: t('다시 시도'), onPress: () => catalog.refetch() }}
        />
      </View>
    ) : todayPiece ? (
      <TodayComparison
        piece={todayPiece}
        wide={sideToday}
        onOpen={openToday}
        sectorId={recoToday?.sectorId}
      />
    ) : null;

  return (
    <ScrollView
      {...scrollInsets}
      className="flex-1 bg-background web:bg-surface-1"
      contentContainerClassName={cn('pb-28', wide ? 'px-7 pt-3' : 'px-4 pt-2')}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      {/* 폰은 맨 위에 검색 칸. 넓은 창은 위 막대에 검색이 있다 */}
      {wide ? null : (
        <View className="mt-2">
          <HomeSearchField />
        </View>
      )}
      {/* 오늘의 비교: 맨 위 한 줄 전체 폭. 시대로 듣기 칸은 뺐다(타임라인은 둘러보기 입구로 들어간다) */}
      <View className={wide ? 'mt-2' : 'mt-5'}>{todaySection}</View>

      <Section
        wide={wide}
        title={t('비교할 수 있는 작품')}
        onAction={() => go(shelfGenre ? `/compare?genre=${shelfGenre}` : '/compare')}>
        {/* 장르 칩: 이 줄만 그 장르로 걸러 본다 (스포티파이 홈 칩) */}
        {genreShelves.shelves.length > 0 ? (
          <ScrollShelf gap={8} className="mb-4">
            <Chip
              className={chipClass}
              label={t('전체')}
              selected={shelfGenre === null}
              onPress={() => setShelfGenre(null)}
            />
            {genreShelves.shelves.map((shelf) => (
              <Chip
                key={shelf.genre}
                className={chipClass}
                label={t(shelf.style.label)}
                selected={shelfGenre === shelf.genre}
                onPress={() => setShelfGenre(shelfGenre === shelf.genre ? null : shelf.genre)}
              />
            ))}
          </ScrollShelf>
        ) : null}
        {catalog.isLoading || (shelfGenre !== null && genreQuery.isLoading) ? (
          <CardSkeletonRow wide={wide} shape="square" />
        ) : shelfPieces.length === 0 ? null : wide ? (
          <ShelfRow
            items={shelfPieces}
            minItemWidth={168}
            gap={gap}
            keyOf={(piece) => piece.pieceId}
            renderItem={(piece, width) => (
              <PieceCard
                piece={piece}
                width={width}
                list={shelfPieces}
                listName={catalogName}
                onPress={() => openPiece(piece)}
              />
            )}
          />
        ) : (
          <ScrollShelf gap={12}>
            {phonePieces.map((piece) => (
              <View key={piece.pieceId} style={{ width: PHONE_PIECE_WIDTH }}>
                <PieceCard
                  piece={piece}
                  width={PHONE_PIECE_WIDTH}
                  list={phonePieces}
                  listName={catalogName}
                  onPress={() => openPiece(piece)}
                />
              </View>
            ))}
          </ScrollShelf>
        )}
      </Section>

      <Section
        wide={wide}
        title={t('연주자')}
        onAction={() => router.push('/artists?type=artist' as Href)}>
        {artistsQuery.isLoading ? (
          <CardSkeletonRow wide={wide} shape="circle" />
        ) : artistsQuery.isError ? (
          <InlineError
            message={t('연주자를 불러오지 못했습니다.')}
            onRetry={() => artistsQuery.refetch()}
          />
        ) : wide ? (
          <ShelfRow
            items={artists}
            minItemWidth={150}
            gap={gap}
            keyOf={(artist) => artist.id}
            renderItem={(artist, width) => (
              <PersonCard
                name={artist.name}
                image={artist.imageUrl}
                caption={getArtistCategoryLabel(artist.category)}
                width={width}
                onPress={() => router.push(`/artist/${artist.id}` as Href)}
                prefetchTarget={{ kind: 'artist', artistId: Number(artist.id) }}
              />
            )}
          />
        ) : (
          <ScrollShelf gap={10}>
            {artists.map((artist) => (
              <View key={artist.id} style={{ width: PHONE_PERSON_WIDTH }}>
                <PersonCard
                  name={artist.name}
                  image={artist.imageUrl}
                  caption={getArtistCategoryLabel(artist.category)}
                  width={PHONE_PERSON_PHOTO}
                  nameLines={2}
                  onPress={() => router.push(`/artist/${artist.id}` as Href)}
                  prefetchTarget={{ kind: 'artist', artistId: Number(artist.id) }}
                />
              </View>
            ))}
          </ScrollShelf>
        )}
      </Section>

      <Section
        wide={wide}
        title={t('작곡가')}
        meta={
          favoritePeriods.length > 0
            ? t('{periods} 먼저', { periods: favoritePeriods.map((period) => t(period)).join('·') })
            : undefined
        }
        onAction={() => router.push('/timeline' as Href)}>
        {composersQuery.isLoading ? (
          <CardSkeletonRow wide={wide} shape="circle" />
        ) : composersQuery.isError ? (
          <InlineError
            message={t('작곡가를 불러오지 못했습니다.')}
            onRetry={() => composersQuery.refetch()}
          />
        ) : wide ? (
          <ShelfRow
            items={featuredComposers}
            minItemWidth={150}
            gap={gap}
            keyOf={(composer) => composer.id}
            renderItem={(composer, width) => (
              <PersonCard
                name={composer.name}
                image={composer.avatarUrl}
                caption={t(composer.period)}
                width={width}
                onPress={() => router.push(`/composer/${composer.id}` as Href)}
                prefetchTarget={{ kind: 'composer', composerId: composer.id }}
              />
            )}
          />
        ) : (
          <ScrollShelf gap={10}>
            {featuredComposers.map((composer) => (
              <View key={composer.id} style={{ width: PHONE_PERSON_WIDTH }}>
                <PersonCard
                  name={composer.name}
                  image={composer.avatarUrl}
                  caption={t(composer.period)}
                  width={PHONE_PERSON_PHOTO}
                  nameLines={2}
                  onPress={() => router.push(`/composer/${composer.id}` as Href)}
                  prefetchTarget={{ kind: 'composer', composerId: composer.id }}
                />
              </View>
            ))}
          </ScrollShelf>
        )}
      </Section>

      <Section
        wide={wide}
        title={concerts.thisWeek ? t('이번 주 공연') : t('다가오는 공연')}
        onAction={() => router.push('/concerts' as Href)}>
        {concertsQuery.isLoading ? (
          <CardSkeletonRow wide={wide} shape="poster" />
        ) : concertsQuery.isError ? (
          <InlineError
            message={t('공연을 불러오지 못했습니다.')}
            onRetry={() => concertsQuery.refetch()}
          />
        ) : concerts.items.length === 0 ? (
          <Text variant="bodySm" className="text-foreground-muted">
            {t('예정된 공연이 없습니다. 공연 탭에서 지역을 바꿔 보세요.')}
          </Text>
        ) : wide ? (
          <ShelfRow
            items={concerts.items}
            minItemWidth={160}
            gap={gap}
            keyOf={(concert) => concert.id}
            renderItem={(concert, width) => (
              <ConcertCard
                concert={concert}
                width={width}
                onPress={() => router.push(`/concert/${concert.id}` as Href)}
              />
            )}
          />
        ) : (
          <View>
            {concerts.items.slice(0, PHONE_CONCERTS).map((concert, index) => (
              <ConcertRow
                key={concert.id}
                concert={concert}
                divider={index > 0}
                onPress={() => router.push(`/concert/${concert.id}` as Href)}
              />
            ))}
          </View>
        )}
      </Section>
    </ScrollView>
  );
}

function Section({
  wide,
  title,
  meta,
  actionLabel,
  onAction,
  children,
}: {
  wide: boolean;
  title: string;
  meta?: string;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
}) {
  useLocale();
  return (
    <View className={wide ? 'mt-11' : 'mt-9'}>
      <ShelfHeader
        title={title}
        meta={meta}
        actionLabel={actionLabel}
        onAction={onAction}
        wide={wide}
      />
      {children}
    </View>
  );
}

function InlineError({ message, onRetry }: { message: string; onRetry: () => void }) {
  useLocale();
  return (
    <View className="flex-row items-center gap-3 rounded-lg bg-surface-2 px-4 py-3">
      <Text variant="bodySm" className="flex-1 text-foreground-muted">
        {message}
      </Text>
      <Pressable onPress={onRetry} accessibilityRole="button" hitSlop={8}>
        <Text variant="label" className="text-primary">
          {t('다시 시도')}
        </Text>
      </Pressable>
    </View>
  );
}

function CardSkeletonRow({
  wide,
  shape,
}: {
  wide: boolean;
  shape: 'square' | 'circle' | 'poster';
}) {
  useLocale();
  // 폰 공연은 세로 목록이라 줄 모양으로 깐다
  if (!wide && shape === 'poster') {
    return (
      <View>
        {Array.from({ length: PHONE_CONCERTS }, (_, index) => (
          <View key={index} className="flex-row items-center gap-3.5 py-2.5">
            <Skeleton className="h-[75px] w-14 rounded-sm" />
            <View className="flex-1 gap-2">
              <Skeleton className="h-3.5 w-4/5" />
              <Skeleton className="h-3 w-1/2" />
            </View>
          </View>
        ))}
      </View>
    );
  }
  const count = wide ? 6 : shape === 'circle' ? 4 : 3;
  return (
    <View className="flex-row gap-4 overflow-hidden">
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          className={cn('gap-2', wide ? 'flex-1' : shape === 'circle' ? 'w-[76px]' : 'w-[148px]')}>
          <Skeleton
            className={cn(
              'w-full',
              shape === 'circle'
                ? 'aspect-square rounded-full'
                : shape === 'poster'
                  ? 'aspect-[3/4] rounded-lg'
                  : 'aspect-square rounded-lg'
            )}
          />
          <Skeleton className="h-3 w-4/5" />
          {wide ? <Skeleton className="h-3 w-1/2" /> : null}
        </View>
      ))}
    </View>
  );
}
