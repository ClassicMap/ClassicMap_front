import { EntityThumb } from '@/components/shared/entity-thumb';
import { EmptyState } from '@/components/ui/empty-state';
import { Icon } from '@/components/ui/icon';
import { MoreLink } from '@/components/ui/more-link';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import {
  artistListName,
  artistPlaylistItems,
  playArtistPiece,
} from '@/features/artist/lib/artist-playlist';
import { PieceCard } from '@/features/home/components/cards';
import { PieceArt } from '@/features/piece/components/piece-art';
import { genreStyle } from '@/lib/design/genre-palette';
import { t, useLocale } from '@/lib/i18n';
import { go } from '@/lib/navigation/go';
import {
  useArtistComparisonPerformances,
  useComparisonPiece,
} from '@/lib/query/hooks/use-comparison-performances';
import type { ComparisonPerformance, ComparisonPiece } from '@/types/models';
import { cn } from '@/lib/utils';
import { AlertCircleIcon, ChevronRightIcon } from 'lucide-react-native';
import * as React from 'react';
import { type LayoutChangeEvent, Pressable, View } from 'react-native';

export interface PieceGroup {
  pieceId: number;
  composerId: number;
  pieceTitle: string;
  composerName: string;
  items: ComparisonPerformance[];
}

/** 받은 비교 구간을 작품별로 묶는다. 구간이 많은 작품이 앞, 같은 작품 안은 곡 순서대로 */
export function groupByPiece(items: readonly ComparisonPerformance[]): PieceGroup[] {
  const groups = new Map<number, PieceGroup>();
  for (const item of items) {
    const existing = groups.get(item.pieceId);
    if (existing) {
      existing.items.push(item);
      continue;
    }
    groups.set(item.pieceId, {
      pieceId: item.pieceId,
      composerId: item.composerId,
      pieceTitle: item.pieceTitle,
      composerName: item.composerName,
      items: [item],
    });
  }
  for (const group of groups.values()) {
    group.items.sort((a, b) => a.startMs - b.startMs);
  }
  return [...groups.values()].sort((a, b) => b.items.length - a.items.length);
}

/** 연주자 화면의 비교 구간 묶음과 재생 목록. 머리 재생 단추와 카드가 같은 목록을 쓴다 */
export function useArtistComparisons(artistId: number, artistName: string) {
  const { locale } = useLocale();
  const query = useArtistComparisonPerformances(artistId);
  const items = React.useMemo(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data, locale]
  );
  const groups = React.useMemo(() => groupByPiece(items), [items, locale]);
  const playItems = React.useMemo(
    () => artistPlaylistItems(groups.flatMap((group) => group.items)),
    [groups, locale]
  );
  const listName = React.useMemo(
    () => artistListName(items, artistId, artistName),
    [items, artistId, artistName, locale]
  );
  // 지금 곡이 이 목록의 연주인지는 연주 id 로 본다. 대표 크레딧(독주자)만 보면 지휘자·악단 화면에서 못 알아본다
  const performanceIds = React.useMemo(
    () => new Set(playItems.flatMap((item) => (item.performanceId ? [item.performanceId] : []))),
    [playItems]
  );
  return { query, items, groups, playItems, listName, performanceIds };
}

/** 카드 칸이 이 폭보다 좁아지지 않게 열 수를 정한다(캔버스 Artist 보드: 1208 폭에 6장) */
const CARD_MIN_WIDTH = 168;
const CARD_GAP = 20;
/** 보이는 줄을 채우려고 저절로 받는 쪽 수의 끝(한 쪽 10구간) */
const AUTO_PAGES = 3;
/** 좁은 화면에서 접어 둘 때 보이는 작품 수 */
const ROW_PREVIEW = 5;

function compareHref(group: PieceGroup): string {
  const first = group.items[0];
  return `/compare?composerId=${group.composerId}&pieceId=${group.pieceId}&sectorId=${first.sectorId}`;
}

/**
 * 비교 카탈로그에서 작품 카드 정보(표지·연주자 얼굴·장르)를 찾는다. 작곡가별 첫 쪽에 없으면
 * 받은 구간으로 표지만 있는 카드를 만든다
 */
function useGroupPiece(group: PieceGroup): ComparisonPiece {
  const found = useComparisonPiece(group.pieceId, group.composerId).data;
  return React.useMemo(
    () =>
      found ?? {
        pieceId: group.pieceId,
        pieceTitle: group.pieceTitle,
        opusNumber: null,
        composerId: group.composerId,
        composerName: group.composerName,
        composerAvatarUrl: null,
        sectorCount: group.items.length,
        performerCount: 1,
        performers: [],
        coverVideoId: group.items[0]?.videoId ?? null,
      },
    [found, group]
  );
}

/**
 * 「연주 비교」: 이 연주자가 친 비교 작품을 카드로 보인다(넓으면 한 줄 격자, 좁으면 줄 목록).
 * 카드를 누르면 그 작품 비교 화면이 이 사람이 친 첫 구간으로 열리고, 재생 단추는 이 사람 연주로 튼다.
 * 목록은 서버가 쪽으로 주므로 받은 만큼만 보이고 「더 보기」로 다음 쪽을 받는다(총수는 다 받은 뒤에만 적는다).
 */
export function ArtistComparisons({
  artistId,
  artistName,
  wide,
}: {
  artistId: number;
  artistName: string;
  wide: boolean;
}) {
  useLocale();
  const { query, items, groups, playItems, listName, performanceIds } = useArtistComparisons(
    artistId,
    artistName
  );
  const [open, setOpen] = React.useState(false);
  const [width, setWidth] = React.useState(0);
  const columns =
    width > 0 ? Math.max(2, Math.floor((width + CARD_GAP) / (CARD_MIN_WIDTH + CARD_GAP))) : 0;
  const cardWidth = columns > 0 ? Math.floor((width - CARD_GAP * (columns - 1)) / columns) : 0;
  const preview = wide ? columns : ROW_PREVIEW;
  const foldable = groups.length > preview || Boolean(query.hasNextPage);
  const shown = open ? groups : groups.slice(0, preview);
  // 서버는 구간을 최근 것부터 쪽으로 줘서 첫 쪽만으로는 작품 두세 개뿐이다. 보이는 한 줄이 찰 때까지만
  // 다음 쪽을 이어 받는다(쪽 수는 AUTO_PAGES 까지)
  const pageCount = query.data?.pages.length ?? 0;
  const needMore =
    preview > 0 &&
    groups.length < preview &&
    Boolean(query.hasNextPage) &&
    !query.isFetchingNextPage &&
    pageCount > 0 &&
    pageCount < AUTO_PAGES;
  React.useEffect(() => {
    if (needMore) void query.fetchNextPage();
  }, [needMore, query]);
  const playPiece = (pieceId: number) => playArtistPiece(playItems, pieceId, listName);

  const header = (
    <View className="mb-3.5 flex-row items-center justify-between gap-3">
      <View className="min-w-0 flex-1 flex-row items-baseline gap-2">
        <Text variant="title3">{t('연주 비교')}</Text>
        {groups.length > 0 && !query.hasNextPage ? (
          <Text variant="caption" numberOfLines={1}>
            {`${t('{count}곡', { count: groups.length })} · ${t('구간 {count}개', { count: items.length })}`}
          </Text>
        ) : null}
      </View>
      {groups.length > 0 && foldable ? (
        <Pressable
          onPress={() => setOpen((value) => !value)}
          accessibilityRole="button"
          aria-expanded={open}
          className="native:active:opacity-60 min-h-11 flex-row items-center gap-0.5 web:hover:opacity-80">
          <Text variant="label" className="font-semibold text-foreground-muted">
            {open ? t('접기') : t('전체 보기')}
          </Text>
          <Icon as={ChevronRightIcon} size={14} className="text-foreground-subtle" />
        </Pressable>
      ) : null}
    </View>
  );

  let body: React.ReactNode;
  if (query.isLoading) {
    body = wide ? (
      <View className="flex-row gap-5">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="aspect-square flex-1 rounded-lg" />
        ))}
      </View>
    ) : (
      <View className="gap-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-14 w-full rounded-lg" />
        ))}
      </View>
    );
  } else if (query.isError) {
    body = (
      <EmptyState
        compact
        icon={AlertCircleIcon}
        tone="error"
        title={t('연주 비교를 불러오지 못했습니다')}
        description={t('잠시 뒤 다시 시도해 주세요.')}
        action={{ label: t('다시 시도'), onPress: () => query.refetch() }}
      />
    );
  } else if (groups.length === 0) {
    body = (
      <Text variant="bodySm" className="text-foreground-muted">
        {t('아직 이 연주자의 비교 구간이 없습니다.')}
      </Text>
    );
  } else if (wide) {
    body = (
      <View className="flex-row flex-wrap" style={{ columnGap: CARD_GAP, rowGap: CARD_GAP + 8 }}>
        {cardWidth > 0
          ? shown.map((group) => (
              <View key={group.pieceId} style={{ width: cardWidth }}>
                <GroupCard
                  group={group}
                  width={cardWidth}
                  performanceIds={performanceIds}
                  onPlay={() => playPiece(group.pieceId)}
                />
              </View>
            ))
          : null}
      </View>
    );
  } else {
    body = (
      <View>
        {shown.map((group, index) => (
          <GroupRow key={group.pieceId} group={group} first={index === 0} />
        ))}
      </View>
    );
  }

  return (
    <View onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}>
      {header}
      {body}
      {open && query.hasNextPage ? (
        <MoreLink
          label={query.isFetchingNextPage ? t('불러오는 중…') : t('더 보기')}
          onPress={() => query.fetchNextPage()}
          disabled={query.isFetchingNextPage}
        />
      ) : null}
    </View>
  );
}

function GroupCard({
  group,
  width,
  performanceIds,
  onPlay,
}: {
  group: PieceGroup;
  width: number;
  performanceIds: ReadonlySet<number>;
  onPlay: () => Promise<boolean>;
}) {
  const piece = useGroupPiece(group);
  return (
    <PieceCard
      piece={piece}
      width={width}
      onPress={() => go(compareHref(group))}
      onPlay={onPlay}
      isCurrentTrack={(track) =>
        track.pieceId === group.pieceId && performanceIds.has(track.performanceId)
      }
    />
  );
}

/** 좁은 화면 줄: 표지 56 · 작품명 · 작곡가·장르 · 오른쪽에 같이 비교되는 연주자 얼굴 */
function GroupRow({ group, first }: { group: PieceGroup; first: boolean }) {
  useLocale();
  const piece = useGroupPiece(group);
  const genre = genreStyle(piece.genre);
  const faces = piece.performers.slice(0, 3);
  return (
    <Pressable
      onPress={() => go(compareHref(group))}
      accessibilityRole="link"
      accessibilityLabel={t('{title} 비교하기', { title: piece.pieceTitle })}
      className={cn(
        'min-h-14 flex-row items-center gap-3 py-2.5 active:bg-surface-2 web:hover:bg-surface-2',
        !first && 'border-t border-border'
      )}>
      <PieceArt
        coverVideoId={piece.coverVideoId}
        fallbackImage={piece.composerAvatarUrl}
        fallbackName={piece.composerName}
        size={56}
        radius={8}
      />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={2} className="text-body-sm font-semibold text-foreground">
          {piece.pieceTitle}
        </Text>
        <Text numberOfLines={1} className="mt-0.5 text-label text-foreground-muted">
          {[piece.composerName, genre ? t(genre.label) : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {faces.length > 0 ? (
        <View className="flex-row">
          {faces.map((performer, index) => (
            <View
              key={performer.artistId}
              className={cn('rounded-full border-2 border-background', index > 0 && '-ml-2')}>
              <EntityThumb
                name={performer.artistName}
                image={performer.imageUrl}
                shape="circle"
                size={24}
              />
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}
