import { EntityThumb } from '@/components/shared/entity-thumb';
import { Icon } from '@/components/ui/icon';
import { OptimizedImage } from '@/components/shared/optimized-image';
import { GenreLink } from '@/features/piece/components/genre-link';
import { Scrim } from '@/components/ui/scrim';
import { Skeleton, SkeletonMedia } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import {
  clipClock,
  clipDurationMs,
  primaryCredit,
  defaultComparisonSector,
  sortComparisonSectors,
  youtubeThumbnailUrl,
} from '@/lib/data/comparison';
import { t, useLocale } from '@/lib/i18n';
import {
  usePieceComparisonSectors,
  useSectorComparisonPerformances,
} from '@/lib/query/hooks/use-comparison-performances';
import type { ComparisonPerformance, ComparisonPiece } from '@/types/models';
import { cn } from '@/lib/utils';
import { PlayIcon } from 'lucide-react-native';
import * as React from 'react';
import { type LayoutChangeEvent, Pressable, View } from 'react-native';

const MAX_PERFORMERS = 4;

export interface TodayComparisonTarget {
  pieceId: number;
  composerId: number;
  sectorId: number;
}

interface TodayComparisonProps {
  piece: ComparisonPiece;
  wide: boolean;
  onOpen: (target: TodayComparisonTarget) => void;
  /** 추천이 정한 처음 열 구간. 없거나 공개 구간이 아니면 기본 구간을 쓴다 */
  sectorId?: number | null;
}

interface PerformerLine {
  performance: ComparisonPerformance;
  name: string;
  image: string | null;
  durationMs: number;
}

/**
 * 나란히 놓을 때 영상 칸 : 글 칸 = 1.35 : 1. 홈 한 줄을 다 차지하는 넓은 화면에서는 영상이 너무 커지지 않게
 * 영상 칸 폭을 묶고 남는 폭은 글 칸(연주자 막대)이 받는다.
 */
const MEDIA_COLUMN = { flex: 1.35, maxWidth: 460 } as const;
/** 연주자 이름 칸 폭: 글 칸의 30%, 96~200px */
const NAME_COLUMN = { ratio: 0.3, min: 96, max: 200 } as const;

/**
 * 홈 히어로: 같은 구간을 연주자별로 한 장에 보여 준다 (설계 문서 7.1).
 * 홈에서는 영상을 불러오지 않고 썸네일만 둔다. 누르면 비교 화면에서 바로 재생된다.
 */
export function TodayComparison({ piece, wide, onOpen, sectorId }: TodayComparisonProps) {
  const { locale } = useLocale();
  const sectorsQuery = usePieceComparisonSectors(piece.pieceId);
  const sector = React.useMemo(() => {
    const sectors = sortComparisonSectors(sectorsQuery.data ?? []);
    return sectors.find((item) => item.id === sectorId) ?? defaultComparisonSector(sectors);
  }, [sectorId, sectorsQuery.data, locale]);
  const performancesQuery = useSectorComparisonPerformances(sector?.id);
  const [selected, setSelected] = React.useState(0);
  const [textWidth, setTextWidth] = React.useState(0);
  const nameWidth = Math.round(
    Math.min(NAME_COLUMN.max, Math.max(NAME_COLUMN.min, textWidth * NAME_COLUMN.ratio))
  );

  const lines = React.useMemo<PerformerLine[]>(() => {
    const images = new Map(
      piece.performers.map((performer) => [performer.artistId, performer.imageUrl])
    );
    return (performancesQuery.data ?? [])
      .filter((performance) => performance.clipStatus === 'ready')
      .slice(0, MAX_PERFORMERS)
      .map((performance) => {
        const credit = primaryCredit(performance);
        return {
          performance,
          name: credit?.artistName ?? t('연주자 정보 없음'),
          image: credit ? (credit.imageUrl ?? images.get(credit.artistId) ?? null) : null,
          durationMs: clipDurationMs(performance),
        };
      });
  }, [performancesQuery.data, piece.performers, locale]);

  React.useEffect(() => setSelected(0), [sector?.id]);

  const loading = sectorsQuery.isLoading || performancesQuery.isLoading;
  // 구간을 못 불러와도 작품 단위로는 열 수 있게 둔다
  const open = () =>
    onOpen({ pieceId: piece.pieceId, composerId: piece.composerId, sectorId: sector?.id ?? 0 });

  if (loading) return <TodaySkeleton wide={wide} />;

  const current = lines[selected] ?? lines[0];
  const thumbnail = current ? youtubeThumbnailUrl(current.performance) : undefined;
  const longest = Math.max(1, ...lines.map((line) => line.durationMs));
  const title = sector ? `${piece.pieceTitle} · ${sector.sectorName}` : piece.pieceTitle;

  // 여는 버튼과 연주자 토글은 형제로 둔다. 버튼 안에 버튼을 넣으면 웹에서 <button>이 겹친다
  // 좁은 화면은 영상 아래 연주자 줄이 토글을 맡아 영상 위에는 재생 표시만 둔다
  const media = (
    <View className={cn('aspect-video w-full overflow-hidden bg-surface-3', wide && 'rounded-xl')}>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={t('{title} 비교 듣기', { title })}
        className="group absolute inset-0">
        {thumbnail || piece.composerAvatarUrl ? (
          <OptimizedImage
            uri={thumbnail ?? piece.composerAvatarUrl}
            resizeMode="cover"
            style={{ width: '100%', height: '100%' }}
          />
        ) : null}
        {wide ? <Scrim from="bottom" opacity={0.78} extent={55} /> : null}
        {/* 가운데 재생: 누르면 비교 화면에서 바로 재생된다 */}
        <View className="absolute inset-0 items-center justify-center">
          <View className="size-14 items-center justify-center rounded-full bg-black/45 web:transition-colors web:duration-fast web:group-hover:bg-primary">
            <Icon as={PlayIcon} size={24} className="ml-1 fill-white text-white" />
          </View>
        </View>
      </Pressable>
      {/* 연주자 토글: 고르면 썸네일과 길이가 바뀐다. 토글 밖을 누르면 아래 여는 버튼이 받는다 */}
      {wide ? (
        <View
          className="absolute bottom-3 left-3 flex-row items-center gap-1.5"
          style={{ pointerEvents: 'box-none' }}>
          {lines.map((line, index) => (
            <Pressable
              key={line.performance.id}
              onPress={() => setSelected(index)}
              onHoverIn={() => setSelected(index)}
              accessibilityRole="button"
              accessibilityState={{ selected: index === selected }}
              accessibilityLabel={t('{name} 연주 미리 보기', { name: line.name })}
              className={cn(
                'rounded-full border-2',
                index === selected ? 'border-primary' : 'border-transparent'
              )}>
              <EntityThumb name={line.name} image={line.image} shape="circle" size={34} />
            </Pressable>
          ))}
          {current ? (
            <Text
              numberOfLines={1}
              className="ml-1.5 text-label font-semibold text-white"
              style={{ pointerEvents: 'none' }}>
              {current.name}
            </Text>
          ) : null}
        </View>
      ) : null}
      {wide && current ? (
        <Text
          className="absolute bottom-3.5 right-3 rounded-xs bg-black/60 px-1.5 py-0.5 font-mono text-caption text-white"
          style={{ pointerEvents: 'none' }}>
          {clipClock(current.durationMs)}
        </Text>
      ) : null}
    </View>
  );

  const heading = (
    <View>
      <View className="flex-row items-center gap-2.5">
        <Text variant="label" className="font-semibold text-primary">
          {t('오늘의 비교')}
        </Text>
        <GenreLink genre={piece.genre} />
      </View>
      <Text numberOfLines={2} className="mt-2 text-title-2 font-bold text-foreground">
        {piece.pieceTitle}
      </Text>
      <Text variant="bodySm" numberOfLines={1} className="mt-1 text-foreground-muted">
        {[piece.composerName, sector?.sectorName].filter(Boolean).join(' · ')}
      </Text>
    </View>
  );

  // 연주자별 길이: 같은 구간인데 길이가 다르다는 게 이 제품의 이야기다. 좁은 화면은 막대 없이 길이만 둔다
  const performerRows = (
    <View className={cn('gap-1', wide ? 'mt-5' : '-mx-1 mt-3.5')}>
      {lines.map((line, index) => (
        <Pressable
          key={line.performance.id}
          onPress={() => setSelected(index)}
          onHoverIn={() => setSelected(index)}
          accessibilityRole="button"
          accessibilityState={{ selected: index === selected }}
          accessibilityLabel={t('{name} 연주 미리 보기', { name: line.name })}
          className={cn(
            'flex-row items-center gap-3 rounded-md',
            wide ? 'px-2 py-1.5' : 'h-11 px-2.5',
            index === selected && 'bg-surface-3'
          )}>
          <EntityThumb name={line.name} image={line.image} shape="circle" size={wide ? 28 : 32} />
          <Text
            numberOfLines={1}
            className={cn(
              'text-body-sm font-semibold',
              !wide && 'flex-1',
              index === selected ? 'text-primary' : 'text-foreground'
            )}
            style={wide ? { width: nameWidth } : undefined}>
            {line.name}
          </Text>
          {wide ? (
            <View className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
              <View
                className={cn(
                  'h-full rounded-full',
                  index === selected ? 'bg-primary' : 'bg-foreground-subtle'
                )}
                style={{ width: `${Math.max(6, (line.durationMs / longest) * 100)}%` }}
              />
            </View>
          ) : null}
          <Text
            variant="mono"
            className={cn(
              'w-11 text-right',
              !wide && 'text-label',
              index === selected && !wide ? 'text-primary' : 'text-foreground-muted'
            )}>
            {clipClock(line.durationMs)}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const actions = (
    <View className={cn('flex-row items-center gap-3', wide ? 'mt-5' : 'mt-3.5')}>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        className="native:active:opacity-80 h-11 flex-row items-center gap-2 rounded-full bg-primary px-5 web:transition-opacity web:hover:opacity-90">
        <Icon as={PlayIcon} size={16} className="fill-primary-foreground text-primary-foreground" />
        <Text
          className={cn('font-bold text-primary-foreground', wide ? 'text-label' : 'text-body-sm')}>
          {t('비교 듣기')}
        </Text>
      </Pressable>
      <Text variant="caption" className={wide ? undefined : 'text-label'}>
        {`${t('연주자 {count}', { count: piece.performerCount })} · ${t('구간 {count}', { count: piece.sectorCount })}`}
      </Text>
    </View>
  );

  if (!wide) {
    return (
      <View className="overflow-hidden rounded-2xl border border-border bg-surface-2">
        {media}
        <View className="px-3.5 py-4">
          {heading}
          {performerRows}
          {actions}
        </View>
      </View>
    );
  }

  return (
    <View className="flex-row gap-7 rounded-2xl bg-surface-2 p-5">
      {/* 클래스만 두면 앱(가로 태블릿)에서 영상 칸이 넓게 늘고 글 칸이 눌렸다. 비율을 style 로도 준다 */}
      <View className="min-w-0 flex-[1.35]" style={MEDIA_COLUMN}>
        {media}
      </View>
      <View
        className="min-w-0 flex-1 justify-between py-1"
        onLayout={(event: LayoutChangeEvent) => setTextWidth(event.nativeEvent.layout.width)}>
        <View>
          {heading}
          {performerRows}
        </View>
        {actions}
      </View>
    </View>
  );
}

export function TodaySkeleton({ wide }: { wide: boolean }) {
  useLocale();
  if (!wide) {
    return (
      <View className="overflow-hidden rounded-2xl border border-border">
        <SkeletonMedia performers={0} className="aspect-video rounded-none" />
        <View className="gap-2 px-3.5 py-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
          <View className="mt-3 gap-3">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-8 w-full" />
            ))}
          </View>
        </View>
      </View>
    );
  }
  return (
    <View className="flex-row gap-7 rounded-2xl border border-border p-5">
      <View className="min-w-0 flex-[1.35]" style={MEDIA_COLUMN}>
        <SkeletonMedia className="aspect-video" />
      </View>
      <View className="flex-1 gap-3 py-1">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-7 w-4/5" />
        <Skeleton className="h-3 w-1/2" />
        <View className="mt-4 gap-3">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-6 w-full" />
          ))}
        </View>
      </View>
    </View>
  );
}
