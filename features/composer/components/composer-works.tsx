import { PieceRow } from '@/features/composer/components/piece-row';
import {
  ListControls,
  PAGE_SIZE,
  PagedList,
  RetryRow,
  Rows,
  RowsSkeleton,
  StarCount,
  type WorkListProps,
} from '@/features/composer/components/composer-work-rows';
import {
  PeriodChips,
  PeriodPreviews,
  PeriodView,
  type PeriodKey,
} from '@/features/composer/components/composer-periods';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { MoreLink } from '@/components/ui/more-link';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { GenreMark } from '@/features/piece/components/genre-mark';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { genreStyle, type PieceGenre } from '@/lib/design/genre-palette';
import {
  PIECE_QUERY_KEYS,
  useComposerCatalog,
  useComposerPieces,
} from '@/lib/query/hooks/use-pieces';
import type {
  ComposerCatalogForm,
  ComposerCatalogGenre,
  ComposerPieceFilter,
  ComposerPieceSort,
} from '@/types/models';
import { SearchIcon, XIcon } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { THEME } from '@/lib/theme';
import { useIsFetching } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { formatNumber, msg, t, useLocale } from '@/lib/i18n';
import { scrollInnerView } from '@/features/composer/lib/scroll-inner-view';
import { searchWords, wordVariants } from '@/features/composer/lib/search-terms';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
  type ViewInstance,
} from 'react-native';
import { ScrollView } from '@/components/ui/scroll-view';

type GenreKey = PieceGenre | 'other';
/** 작품 목록을 갈래로 묶어 보는지, 생애 시기로 묶어 보는지 */
type WorksView = 'genre' | 'period';

const VIEW_OPTIONS: { value: WorksView; label: string }[] = [
  { value: 'genre', label: msg('갈래별') },
  { value: 'period', label: msg('시기별') },
];

/** 갈래가 이 수보다 많으면 형식으로 묶는다 */
const GROUP_BY_FORM_FROM = 12;
/** 전체 보기에서 갈래마다 보이는 작품 수 */
const PREVIEW_SIZE = 5;
/** 형식 묶음에서 처음 보이는 작품 수 */
const FORM_PREVIEW_SIZE = 6;

/**
 * 검색어를 데이터 표기로도 강조한다(서버 검색과 같은 낱말 묶음):
 * 에튀드·Etude → 연습곡·Étude, 교향곡 → Symphony, 5번 → No. 5, op 9 → Op. 9
 */
function highlightTerms(q: string): string[] {
  const terms = new Set<string>();
  for (const word of searchWords(q)) {
    for (const variant of wordVariants(word)) terms.add(variant);
    terms.add(word.replace(/^op\.?\s*(\d)/i, 'Op. $1'));
  }
  return [...terms];
}

const SEARCH_DEBOUNCE_MS = 200;
/** 작품 영역 안 칸 사이 간격. 검색 칸의 제자리를 셈할 때도 쓴다 */
const SECTION_GAP = 16;
/** 웹에서 위에 붙은 검색 칸의 위아래 여백. 제자리를 지키도록 같은 만큼 바깥 여백을 당긴다 */
const STICKY_PAD = Platform.OS === 'web' ? 8 : 0;
const STICKY_STYLE = { marginVertical: -STICKY_PAD, paddingVertical: STICKY_PAD };
/** 입력을 멈추고 결과가 다 온 뒤 이만큼 지나면 잡아 둔 빈자리를 거둔다 */
const SETTLE_MS = 700;
/** 빈자리를 거두는 시간(웹 transition-[min-height] duration-300 과 같다) */
const RELEASE_MS = 300;

function genreKey(genre: ComposerCatalogGenre): GenreKey {
  return genre.genre ?? 'other';
}

function genreLabel(key: GenreKey): string {
  return key === 'other' ? t('기타') : t(genreStyle(key)?.label ?? key);
}

export interface ComposerWorksProps extends WorkListProps {
  composerName: string;
  /** 섹션 머리 오른쪽(작품 추가 등) */
  headerAction?: React.ReactNode;
  /** 작품 영역을 품은 화면 스크롤. 검색 칸을 화면 위로 맞추는 데 쓴다 */
  scrollRef?: React.RefObject<ScrollViewInstance | null>;
  /**
   * 바깥에서 작품 하나를 찾아 보이게 한다(「대표곡」 카드). key 가 바뀔 때마다 전체 갈래에서
   * q 로 찾고 검색 칸을 화면 위로 올린다
   */
  reveal?: { q: string; key: number } | null;
  /** 바깥에서 생애 시기 하나를 펼쳐 보이게 한다(소개 「생애」 칸). key 가 바뀔 때마다 시기별 보기로 바꾸고 올린다 */
  revealPeriod?: { ordinal: number; key: number } | null;
}

type AlignMode = 'focus' | 'reset' | 'show';

/**
 * 작곡가 작품 영역: 작곡가 안 검색, 갈래 칩, 전체 보기(갈래마다 5곡), 갈래 보기(형식 묶음·정렬·대표곡만).
 * 갈래 안 기본 순서는 작품번호순이고 대표곡은 자리를 옮기지 않고 표시만 한다.
 * 생애 시기를 둔 작곡가는 머리에서 「시기별」로 바꿔 볼 수 있다: 시기 칩, 전체 보기(시기마다 대표 작품 5곡,
 * 맨 끝에 접어 둔 시기 미상), 시기 보기(정렬·대표곡만, 기본은 작곡 연도순). 시기가 없으면 전환을 그리지 않는다.
 *
 * 검색·갈래를 바꿀 때 화면이 움직이지 않게 한다.
 * - 검색창과 갈래 칩은 웹에서 화면 위에 붙는다(sticky).
 * - 검색어·갈래가 바뀌면 아래 칸이 화면 높이만큼 자리를 잡는다. 결과가 짧아져도 문서가 줄어 스크롤이
 *   밀리는 일이 없어서 치는 동안 화면이 가만히 있다. 입력을 멈추고 결과가 다 오면 그 빈자리를 부드럽게
 *   거두어 보통 페이지 끝처럼 둔다(좁은 화면은 키보드가 떠 있는 동안 거두지 않는다).
 * - 검색 칸이 위에 붙어 있을 때 검색어·갈래가 바뀌면 그 칸의 제자리로 스크롤을 돌린다. 붙은 칸은 그대로
 *   보이고 아래 목록만 처음부터 다시 보인다.
 * - 좁은 화면은 검색창을 누르면 화면 위로 올린다(모바일 검색 화면처럼 위는 검색창, 아래는 결과).
 */
export function ComposerWorks(props: ComposerWorksProps) {
  const { locale } = useLocale();
  const { composerId, composerName, headerAction, scrollRef } = props;
  const { colorScheme } = useColorScheme();
  const { layout } = useBreakpoint();
  const narrow = layout !== 'desktop' && layout !== 'wide';
  const { height: windowHeight } = useWindowDimensions();
  // 앱은 화면이 상태 표시줄 밑까지 그려지므로 검색 칸을 그만큼 아래에 세운다(웹은 위에 붙는다)
  const insets = useSafeAreaInsets();
  const topInset = Platform.OS === 'web' ? 0 : insets.top;
  const headerRef = React.useRef<ViewInstance>(null);
  const catalogQuery = useComposerCatalog(composerId);
  const catalog = catalogQuery.data;
  const [genre, setGenre] = React.useState<GenreKey | 'all'>('all');
  const [sort, setSort] = React.useState<ComposerPieceSort>('catalogue');
  const [view, setView] = React.useState<WorksView>('genre');
  const [period, setPeriod] = React.useState<PeriodKey>('all');
  const [periodSort, setPeriodSort] = React.useState<ComposerPieceSort>('year');
  const [notableOnly, setNotableOnly] = React.useState(false);
  const [text, setText] = React.useState('');
  const [q, setQ] = React.useState('');
  const [focused, setFocused] = React.useState(false);

  React.useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const selected =
    genre === 'all' ? undefined : catalog?.genres.find((item) => genreKey(item) === genre);
  const periods = catalog?.periods ?? [];
  // 시기가 없는 작곡가(또는 시기 칸이 없는 옛 서버)는 갈래 보기만 있다
  const byPeriod = view === 'period' && periods.length > 0;
  const selectedPeriod =
    period === 'all' ? undefined : periods.find((item) => item.ordinal === period);
  const searching = q.length > 0;
  // 검색은 고른 갈래(시기별이면 고른 시기) 안에서 하고, 관련도순으로 받는다. 검색어가 바뀌는 동안 앞 결과를 그대로 둔다
  const searchFilter: ComposerPieceFilter = byPeriod
    ? { q, sort: 'relevance', period: selectedPeriod?.ordinal }
    : { q, sort: 'relevance', genre: genre === 'all' ? undefined : genre };
  const searchQuery = useComposerPieces(composerId, searchFilter, {
    pageSize: PAGE_SIZE,
    enabled: searching,
    keepPrevious: true,
  });
  const pendingSearch = text.trim() !== q || (searching && searchQuery.isFetching);
  // 검색 중 갈래 칩에는 그 갈래의 결과 수를 보인다(검색어와 상관없는 갈래 순서·이름은 전체 목록 그대로)
  const resultCatalog = useComposerCatalog(composerId, q).data;
  const resultCounts = React.useMemo(() => {
    if (!searching || !resultCatalog) return null;
    const byGenre = new Map<GenreKey, number>();
    for (const item of resultCatalog.genres) byGenre.set(genreKey(item), item.count);
    const byPeriodCount = new Map<number, number>();
    for (const item of resultCatalog.periods) byPeriodCount.set(item.ordinal, item.count);
    return { total: resultCatalog.total, byGenre, byPeriod: byPeriodCount };
  }, [searching, resultCatalog, locale]);

  const alignSearchBlock = React.useCallback(
    (mode: AlignMode) => {
      const scroll = scrollRef?.current;
      const header = headerRef.current;
      const viewport = scroll?.getNativeScrollRef();
      if (!scroll || !header || !viewport) return;
      header.measureLayout(scrollInnerView(scroll), (_x, headerY, _width, headerHeight) => {
        // 검색 칸의 제자리(스크롤 안 위치). 붙어 있어도 머리 줄은 제자리에 있어서 머리 줄로 잰다
        const homeY = headerY + headerHeight + SECTION_GAP - STICKY_PAD - topInset;
        header.measureInWindow((_hx, headerTop) => {
          viewport.measureInWindow((_vx, viewportTop, _vw, viewportHeight) => {
            const screenY =
              headerTop + headerHeight + SECTION_GAP - STICKY_PAD - viewportTop - topInset;
            const move =
              mode === 'show' || (mode === 'focus' ? screenY > viewportHeight * 0.3 : screenY < 0);
            if (move) scroll.scrollTo({ y: Math.max(0, homeY), animated: mode !== 'reset' });
          });
        });
      });
    },
    [scrollRef, topInset]
  );

  // 검색어·갈래가 바뀐 그 렌더부터 빈자리를 잡고(holding), 입력이 멈추고 받을 것이 없으면 거둔다
  const viewKey = `${byPeriod ? `period\u0000${period}` : `genre\u0000${genre}`}\u0000${q}`;
  const [settledKey, setSettledKey] = React.useState(viewKey);
  const holding = settledKey !== viewKey;
  // 거둘 때는 실제 목록 높이까지만 줄여서 움직임이 그 높이에서 부드럽게 멎게 한다
  const [contentHeight, setContentHeight] = React.useState(0);
  const [releasing, setReleasing] = React.useState(false);
  const fetching = useIsFetching({ queryKey: PIECE_QUERY_KEYS.byComposer(composerId) }) > 0;
  const typing = text.trim() !== q;
  const keyboardUp = narrow && focused;
  React.useEffect(() => {
    if (!holding || typing || fetching || keyboardUp) return;
    const timer = setTimeout(() => {
      setSettledKey(viewKey);
      setReleasing(true);
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [holding, typing, fetching, keyboardUp, viewKey]);
  React.useEffect(() => {
    if (!releasing) return;
    const timer = setTimeout(() => setReleasing(false), RELEASE_MS + 50);
    return () => clearTimeout(timer);
  }, [releasing]);
  const reserveHeight = holding ? windowHeight : releasing ? contentHeight : 0;

  // 검색어·갈래가 바뀌면 새 목록을 처음부터 보인다(검색 칸이 위에 붙어 있을 때만 움직인다)
  const firstRender = React.useRef(true);
  React.useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    alignSearchBlock('reset');
  }, [q, genre, byPeriod, period, alignSearchBlock]);

  const clearSearch = React.useCallback(() => {
    setText('');
    setQ('');
  }, []);

  // 「대표곡」 카드에서 작품을 찾으면 전체 갈래에서 그 제목으로 찾고 검색 칸을 화면 위로 올린다
  // (같은 key 로 다시 그려질 때 지운 검색어를 되살리지 않도록 key 가 바뀔 때만 돈다)
  const revealKey = props.reveal?.key;
  const revealQuery = props.reveal?.q;
  const alignRef = React.useRef(alignSearchBlock);
  alignRef.current = alignSearchBlock;
  React.useEffect(() => {
    if (revealKey === undefined || !revealQuery) return;
    setGenre('all');
    setPeriod('all');
    setText(revealQuery);
    setQ(revealQuery);
    // 검색 결과 칸이 자리를 잡은 뒤 옮긴다
    const timer = setTimeout(() => alignRef.current('show'), 50);
    return () => clearTimeout(timer);
  }, [revealKey, revealQuery]);

  // 소개 「생애」 칸의 「이 시기 작품 N곡」: 시기별 보기로 바꾸고 그 시기를 고른다
  const periodKey = props.revealPeriod?.key;
  const periodOrdinal = props.revealPeriod?.ordinal;
  React.useEffect(() => {
    if (periodKey === undefined || periodOrdinal === undefined) return;
    setText('');
    setQ('');
    setView('period');
    setPeriod(periodOrdinal);
    setNotableOnly(false);
    const timer = setTimeout(() => alignRef.current('show'), 50);
    return () => clearTimeout(timer);
  }, [periodKey, periodOrdinal]);

  const viewToggle =
    periods.length > 0 && catalog && catalog.total > 0 ? (
      <SegmentedControl
        options={VIEW_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
        value={view}
        onChange={(next) => {
          setView(next);
          setNotableOnly(false);
        }}
        accessibilityLabel={t('작품 묶는 방법')}
      />
    ) : null;
  const toggleBelow = narrow && headerAction != null;

  return (
    <View style={{ gap: SECTION_GAP }}>
      {/* 머리 줄: 좁은 화면에 머리 단추(작품 추가)까지 있으면 보기 전환은 아래 줄로 내린다 */}
      <View ref={headerRef} className="gap-3">
        <View className="flex-row items-center justify-between gap-2">
          <View className="min-w-0 flex-1 flex-row items-baseline gap-2">
            <Text variant="title3">{t('작품')}</Text>
            {catalog ? (
              <Text variant="caption" numberOfLines={1} className="shrink tabular-nums">
                {t('{n}곡', { count: catalog.total, n: formatNumber(catalog.total) })}
              </Text>
            ) : null}
          </View>
          <View className="flex-row items-center gap-2">
            {viewToggle && !toggleBelow ? viewToggle : null}
            {headerAction}
          </View>
        </View>
        {viewToggle && toggleBelow ? viewToggle : null}
      </View>

      {/* 검색창과 갈래 칩: 웹에서는 화면 위에 붙는다 */}
      <View
        className="gap-3 web:sticky web:top-0 web:z-raised web:bg-surface-1"
        style={STICKY_STYLE}>
        <View className="flex-row items-center gap-2 rounded-full border border-border bg-surface-1 px-3 web:focus-within:border-ring">
          {text && pendingSearch ? (
            <ActivityIndicator
              size="small"
              color={THEME[colorScheme === 'dark' ? 'dark' : 'light'].mutedForeground}
              style={{ width: 16, height: 16 }}
            />
          ) : (
            <Icon as={SearchIcon} size={16} className="text-foreground-subtle" />
          )}
          <Input
            value={text}
            onChangeText={setText}
            onKeyPress={(event) => {
              if (Platform.OS === 'web' && event.nativeEvent.key === 'Escape') clearSearch();
            }}
            onFocus={() => {
              setFocused(true);
              if (narrow) alignSearchBlock('focus');
            }}
            onBlur={() => setFocused(false)}
            onSubmitEditing={() => setQ(text.trim())}
            placeholder={t('{name} 작품에서 찾기 · 제목, 작품번호, 별칭', { name: composerName })}
            accessibilityLabel={t('{name} 작품에서 찾기', { name: composerName })}
            returnKeyType="search"
            className="h-10 flex-1 border-0 bg-transparent px-0 shadow-none web:focus-visible:border-transparent web:focus-visible:ring-0 dark:bg-transparent"
          />
          {text ? (
            <Pressable onPress={clearSearch} accessibilityLabel={t('검색어 지우기')} hitSlop={8}>
              <Icon as={XIcon} size={16} className="text-foreground-subtle" />
            </Pressable>
          ) : null}
        </View>
        {catalog && catalog.total > 0 && byPeriod ? (
          <PeriodChips
            tall={narrow}
            periods={periods}
            total={catalog.total}
            value={period}
            resultCounts={
              resultCounts ? { total: resultCounts.total, byPeriod: resultCounts.byPeriod } : null
            }
            onChange={(next) => {
              setPeriod(next);
              setNotableOnly(false);
            }}
          />
        ) : catalog && catalog.total > 0 ? (
          <GenreChips
            tall={narrow}
            genres={catalog.genres}
            total={catalog.total}
            value={genre}
            resultCounts={resultCounts}
            onChange={(next) => {
              setGenre(next);
              setNotableOnly(false);
            }}
          />
        ) : null}
        {/* 위에 붙었을 때 아래로 지나가는 목록과의 경계를 부드럽게 한다(붙지 않으면 칸 사이 빈자리에 깔린다) */}
        {Platform.OS === 'web' ? (
          <View
            pointerEvents="none"
            className="absolute inset-x-0 top-full h-2 bg-gradient-to-b from-surface-1 to-transparent"
          />
        ) : null}
      </View>

      {catalogQuery.isLoading ? (
        <RowsSkeleton count={6} />
      ) : catalogQuery.isError || !catalog ? (
        <RetryRow
          message={t('작품 목록을 불러오지 못했습니다. 다시 시도해 주세요.')}
          onRetry={() => catalogQuery.refetch()}
        />
      ) : catalog.total === 0 ? (
        <Text variant="bodySm" className="text-foreground-muted">
          {t('아직 등록된 작품이 없습니다.')}
        </Text>
      ) : (
        // 바뀌는 동안은 화면 높이만큼 자리를 잡고(바로), 거둘 때는 줄어드는 것을 부드럽게 보인다(웹)
        <View
          className={cn(
            !holding && releasing && 'web:transition-[min-height] web:duration-300 web:ease-out'
          )}
          style={{ minHeight: reserveHeight }}>
          <View onLayout={(event) => setContentHeight(event.nativeEvent.layout.height)}>
            {searching ? (
              <SearchResults
                {...props}
                q={q}
                query={searchQuery}
                scopeKind={byPeriod ? 'period' : 'genre'}
                genreLabel={
                  byPeriod
                    ? (selectedPeriod?.name ?? null)
                    : genre === 'all'
                      ? null
                      : genreLabel(genre)
                }
                onSearchAll={() => (byPeriod ? setPeriod('all') : setGenre('all'))}
                onClear={clearSearch}
              />
            ) : byPeriod && selectedPeriod ? (
              <PeriodView
                {...props}
                period={selectedPeriod}
                sort={periodSort}
                onSort={setPeriodSort}
                notableOnly={notableOnly}
                onNotableOnly={setNotableOnly}
              />
            ) : byPeriod ? (
              <PeriodPreviews
                {...props}
                periods={periods}
                unknownCount={catalog.unknownPeriodCount}
                onOpen={(ordinal) => setPeriod(ordinal)}
              />
            ) : genre === 'all' || !selected ? (
              <View className="gap-8">
                {catalog.genres.map((item) => (
                  <GenrePreview
                    key={genreKey(item)}
                    {...props}
                    genre={item}
                    onOpen={() => setGenre(genreKey(item))}
                  />
                ))}
              </View>
            ) : (
              <GenreView
                {...props}
                genre={selected}
                sort={sort}
                onSort={setSort}
                notableOnly={notableOnly}
                onNotableOnly={setNotableOnly}
              />
            )}
          </View>
        </View>
      )}
    </View>
  );
}

function GenreChips({
  genres,
  total,
  value,
  resultCounts,
  onChange,
  tall,
}: {
  /** 좁은 화면: 누르는 곳 44 */
  tall: boolean;
  genres: ComposerCatalogGenre[];
  total: number;
  value: GenreKey | 'all';
  /** 검색 중이면 갈래마다 검색 결과 수. 칩 순서와 이름은 그대로 두고 수만 바꾼다(결과 0 인 갈래는 흐리게) */
  resultCounts: { total: number; byGenre: ReadonlyMap<GenreKey, number> } | null;
  onChange: (next: GenreKey | 'all') => void;
}) {
  useLocale();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
      <Chip
        label={t('전체')}
        count={resultCounts ? resultCounts.total : total}
        selected={value === 'all'}
        onPress={() => onChange('all')}
        className={cn(tall && 'h-11 px-4')}
      />
      {genres.map((item) => {
        const key = genreKey(item);
        const count = resultCounts ? (resultCounts.byGenre.get(key) ?? 0) : item.count;
        return (
          <Chip
            key={key}
            label={genreLabel(key)}
            count={count}
            selected={value === key}
            onPress={() => onChange(key)}
            className={cn(
              'pl-1',
              tall && 'h-11 pl-1.5 pr-4',
              count === 0 && value !== key && 'opacity-40'
            )}
            leading={<GenreMark genre={item.genre} size={24} />}
          />
        );
      })}
    </ScrollView>
  );
}

function GenreHeader({ genre, notableCount }: { genre: GenreKey; notableCount: number }) {
  useLocale();
  return (
    <View className="flex-row items-center gap-2.5">
      <GenreMark genre={genre === 'other' ? null : genre} size={28} />
      <Text className="text-body font-semibold text-foreground">{genreLabel(genre)}</Text>
      {notableCount > 0 ? <StarCount count={notableCount} /> : null}
    </View>
  );
}

function GenrePreview({
  genre,
  onOpen,
  ...props
}: ComposerWorksProps & { genre: ComposerCatalogGenre; onOpen: () => void }) {
  useLocale();
  const key = genreKey(genre);
  const query = useComposerPieces(
    props.composerId,
    { genre: key, sort: 'notable' },
    { pageSize: PREVIEW_SIZE }
  );
  const pieces = query.data?.pages[0] ?? [];
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <GenreHeader genre={key} notableCount={genre.notableCount} />
        <Text variant="caption" className="tabular-nums">
          {t('{n}곡', { count: genre.count, n: formatNumber(genre.count) })}
        </Text>
      </View>
      {query.isLoading ? (
        <RowsSkeleton count={Math.min(genre.count, PREVIEW_SIZE)} />
      ) : query.isError ? (
        <RetryRow
          message={t('{name} 작품을 불러오지 못했습니다. 다시 시도해 주세요.', {
            name: genreLabel(key),
          })}
          onRetry={() => query.refetch()}
        />
      ) : (
        <Rows pieces={pieces} {...props} />
      )}
      {genre.count > PREVIEW_SIZE ? (
        <MoreLink
          label={t('{name} {n}곡 모두 보기', {
            name: genreLabel(key),
            count: genre.count,
            n: formatNumber(genre.count),
          })}
          onPress={onOpen}
        />
      ) : null}
    </View>
  );
}

function GenreView({
  genre,
  sort,
  onSort,
  notableOnly,
  onNotableOnly,
  ...props
}: ComposerWorksProps & {
  genre: ComposerCatalogGenre;
  sort: ComposerPieceSort;
  onSort: (sort: ComposerPieceSort) => void;
  notableOnly: boolean;
  onNotableOnly: (value: boolean) => void;
}) {
  useLocale();
  const key = genreKey(genre);
  const grouped = genre.count >= GROUP_BY_FORM_FROM && genre.forms.length > 1;
  const forms = notableOnly ? genre.forms.filter((form) => form.notableCount > 0) : genre.forms;
  return (
    <View className="gap-4">
      <ListControls
        sort={sort}
        onSort={onSort}
        notableCount={genre.notableCount}
        notableOnly={notableOnly}
        onNotableOnly={onNotableOnly}
      />
      {grouped ? (
        forms.length === 0 ? (
          <Text variant="bodySm" className="text-foreground-muted">
            {t("이 갈래에는 대표곡 표시가 붙은 작품이 없어요. '대표곡만'을 끄면 전체가 보여요.")}
          </Text>
        ) : (
          <View className="gap-6">
            {forms.map((form) => (
              <FormGroup
                key={form.formKey}
                {...props}
                filter={{ genre: key, form: form.formKey, sort, notable: notableOnly || undefined }}
                form={form}
                notableOnly={notableOnly}
              />
            ))}
          </View>
        )
      ) : (
        <PagedList {...props} filter={{ genre: key, sort, notable: notableOnly || undefined }} />
      )}
    </View>
  );
}

function FormGroup({
  form,
  filter,
  notableOnly,
  ...props
}: ComposerWorksProps & {
  form: ComposerCatalogForm;
  filter: ComposerPieceFilter;
  notableOnly: boolean;
}) {
  useLocale();
  const [open, setOpen] = React.useState(false);
  const total = notableOnly ? form.notableCount : form.count;
  const preview = useComposerPieces(props.composerId, filter, {
    pageSize: FORM_PREVIEW_SIZE,
    enabled: !open,
  });
  return (
    <View className="gap-1">
      <View className="flex-row items-center gap-2 pb-1.5">
        <Text className="text-body-sm font-semibold text-foreground-muted">{t(form.name)}</Text>
        <Text variant="caption" className="tabular-nums">
          {t('{n}곡', { count: total, n: formatNumber(total) })}
        </Text>
        {!notableOnly && form.notableCount > 0 ? <StarCount count={form.notableCount} /> : null}
      </View>
      {open ? (
        <PagedList {...props} filter={filter} bare onCollapse={() => setOpen(false)} />
      ) : preview.isLoading ? (
        <RowsSkeleton count={Math.min(total, FORM_PREVIEW_SIZE)} />
      ) : preview.isError ? (
        <RetryRow
          message={t('{name} 작품을 불러오지 못했습니다. 다시 시도해 주세요.', {
            name: t(form.name),
          })}
          onRetry={() => preview.refetch()}
        />
      ) : (
        <>
          <Rows pieces={preview.data?.pages[0] ?? []} {...props} />
          {total > FORM_PREVIEW_SIZE ? (
            <MoreLink
              label={t('{count}곡 더 보기', { count: total - FORM_PREVIEW_SIZE })}
              onPress={() => setOpen(true)}
            />
          ) : null}
        </>
      )}
    </View>
  );
}

function SearchResults({
  q,
  query,
  genreLabel: scope,
  scopeKind,
  onSearchAll,
  onClear,
  ...props
}: ComposerWorksProps & {
  q: string;
  query: ReturnType<typeof useComposerPieces>;
  /** 고른 갈래(시기별이면 시기) 이름. null 이면 전체에서 찾는다 */
  genreLabel: string | null;
  scopeKind: 'genre' | 'period';
  onSearchAll: () => void;
  onClear: () => void;
}) {
  const { locale } = useLocale();
  const pieces = React.useMemo(() => query.data?.pages.flat() ?? [], [query.data, locale]);
  const terms = React.useMemo(() => highlightTerms(q), [q, locale]);
  // 첫 검색에만 자리표시를 보이고, 그 뒤로는 앞 결과를 흐리게 둔 채 새 결과를 기다린다.
  // 결과 수 줄은 어느 때나 같은 자리에 한 줄로 두어 아래 목록이 위아래로 밀리지 않게 한다
  const firstLoad = query.isLoading && pieces.length === 0;
  const stale = query.isPlaceholderData || firstLoad;
  const params = { q, scope: scope ?? '' };
  const found = {
    ...params,
    count: pieces.length,
    n: `${pieces.length}${query.hasNextPage ? '+' : ''}`,
  };
  return (
    <View className="gap-2">
      <View className="flex-row items-baseline justify-between gap-3">
        <Text
          variant="caption"
          numberOfLines={1}
          className="flex-1"
          accessibilityLiveRegion="polite">
          {query.isError
            ? scope
              ? t("{scope}에서 '{q}' 검색하지 못했어요", params)
              : t("'{q}' 검색하지 못했어요", params)
            : stale
              ? scope
                ? t("{scope}에서 '{q}' 찾는 중…", params)
                : t("'{q}' 찾는 중…", params)
              : pieces.length === 0
                ? scope
                  ? t("{scope}에서 '{q}'에 맞는 작품이 없어요", params)
                  : t("'{q}'에 맞는 작품이 없어요", params)
                : scope
                  ? t("{scope}에서 '{q}' {n}곡", found)
                  : t("'{q}' {n}곡", found)}
        </Text>
        <Pressable onPress={onClear} hitSlop={6} accessibilityRole="button">
          <Text variant="label" className="text-foreground-muted">
            {t('검색 지우기')}
          </Text>
        </Pressable>
      </View>
      {query.isError ? (
        <RetryRow
          message={t('검색하지 못했습니다. 다시 시도해 주세요.')}
          onRetry={() => query.refetch()}
        />
      ) : firstLoad ? (
        <RowsSkeleton count={3} />
      ) : pieces.length === 0 && !stale ? (
        <View className="gap-2 rounded-lg bg-surface-2 px-4 py-3.5">
          <Text variant="bodySm" className="text-foreground-muted">
            {t(
              '작품번호(Op. 28, K. 331), 별칭(빗방울, 운명), 형식(녹턴, 소나타)으로도 찾을 수 있어요.'
            )}
          </Text>
          {scope ? (
            <Pressable onPress={onSearchAll} hitSlop={6} className="self-start">
              <Text variant="label" className="text-primary">
                {scopeKind === 'period'
                  ? t("전체 시기에서 '{q}' 찾기", { q })
                  : t("전체 갈래에서 '{q}' 찾기", { q })}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View
          className="web:transition-opacity web:duration-150"
          style={{ opacity: stale ? 0.55 : 1 }}>
          <View className="border-t border-border">
            {pieces.map((piece) => (
              <PieceRow
                key={piece.id}
                piece={piece}
                highlight={terms}
                leading={<GenreMark genre={piece.genre ?? null} size={22} />}
                comparable={props.comparableIds.has(piece.id)}
                canEdit={props.canEdit}
                onCompare={() => props.onCompare(piece.id)}
                onComparePart={props.onCompare}
                onEdit={() => props.onEdit(piece)}
                onDelete={() => props.onDelete(piece)}
              />
            ))}
          </View>
          {query.hasNextPage ? (
            <MoreLink
              label={query.isFetchingNextPage ? t('불러오는 중…') : t('더 보기')}
              onPress={() => query.fetchNextPage()}
              disabled={query.isFetchingNextPage}
            />
          ) : null}
        </View>
      )}
    </View>
  );
}
