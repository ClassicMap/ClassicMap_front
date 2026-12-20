import { NotableStar, PieceRow } from '@/features/composer/components/piece-row';
import { Chip } from '@/components/ui/chip';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { cn } from '@/lib/utils';
import { MoreLink } from '@/components/ui/more-link';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useComposerPieces } from '@/lib/query/hooks/use-pieces';
import { msg, t, useLocale } from '@/lib/i18n';
import type { ComposerPiece, ComposerPieceFilter, ComposerPieceSort, Piece } from '@/types/models';
import * as React from 'react';
import { Pressable, View } from 'react-native';

/** 작품 목록 한 번에 받는 수 */
export const PAGE_SIZE = 30;

const SORTS: { key: ComposerPieceSort; label: string }[] = [
  { key: 'catalogue', label: msg('작품번호순') },
  { key: 'year', label: msg('작곡 연도순') },
  { key: 'notable', label: msg('대표곡 먼저') },
];

/** 작품 행의 비교·수정·삭제 */
export interface WorkRowActions {
  comparableIds: ReadonlySet<number>;
  canEdit: boolean;
  onCompare: (pieceId: number) => void;
  onEdit: (piece: Piece) => void;
  onDelete: (piece: Piece) => void;
}

/** 작곡가 작품 목록 한 칸(갈래·형식·시기)이 받는 값 */
export interface WorkListProps extends WorkRowActions {
  composerId: number;
}

export function Rows({
  pieces,
  ...actions
}: WorkRowActions & { pieces: readonly ComposerPiece[] }) {
  useLocale();
  return (
    <View className="border-t border-border">
      {pieces.map((piece) => (
        <PieceRow
          key={piece.id}
          piece={piece}
          comparable={actions.comparableIds.has(piece.id)}
          canEdit={actions.canEdit}
          onCompare={() => actions.onCompare(piece.id)}
          onComparePart={actions.onCompare}
          onEdit={() => actions.onEdit(piece)}
          onDelete={() => actions.onDelete(piece)}
        />
      ))}
    </View>
  );
}

export function PagedList({
  filter,
  bare,
  onCollapse,
  ...props
}: WorkListProps & { filter: ComposerPieceFilter; bare?: boolean; onCollapse?: () => void }) {
  const { locale } = useLocale();
  const query = useComposerPieces(props.composerId, filter, { pageSize: PAGE_SIZE });
  const pieces = React.useMemo(() => query.data?.pages.flat() ?? [], [query.data, locale]);
  if (query.isLoading) return <RowsSkeleton count={6} />;
  if (query.isError)
    return (
      <RetryRow
        message={t('작품 목록을 불러오지 못했습니다. 다시 시도해 주세요.')}
        onRetry={() => query.refetch()}
      />
    );
  return (
    <View className={bare ? undefined : 'gap-2'}>
      <Rows pieces={pieces} {...props} />
      <View className="flex-row gap-4">
        {query.hasNextPage ? (
          <MoreLink
            label={query.isFetchingNextPage ? t('불러오는 중…') : t('더 보기')}
            onPress={() => query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
          />
        ) : null}
        {onCollapse ? <MoreLink label={t('접기')} onPress={onCollapse} collapse /> : null}
      </View>
    </View>
  );
}

export function RowsSkeleton({ count }: { count: number }) {
  useLocale();
  return (
    <View className="gap-2">
      {Array.from({ length: Math.max(count, 1) }, (_, index) => (
        <Skeleton key={index} className="h-12 w-full rounded-lg" />
      ))}
    </View>
  );
}

export function RetryRow({ message, onRetry }: { message: string; onRetry: () => void }) {
  useLocale();
  return (
    <View className="flex-row items-center gap-3 rounded-lg bg-surface-2 px-4 py-3">
      <Text variant="bodySm" className="flex-1 text-foreground-muted">
        {message}
      </Text>
      <Pressable onPress={onRetry} hitSlop={8}>
        <Text variant="label" className="text-primary">
          {t('다시 시도')}
        </Text>
      </Pressable>
    </View>
  );
}

export function StarCount({ count }: { count: number }) {
  useLocale();
  return (
    <View
      className="flex-row items-center gap-1"
      accessibilityLabel={t('대표곡 {count}곡', { count })}>
      <NotableStar size={11} />
      <Text variant="caption" className="tabular-nums">
        {count}
      </Text>
    </View>
  );
}

/** 갈래·시기 보기 위 정렬 칩과 '대표곡만'(대표곡이 있을 때만) */
export function ListControls({
  sort,
  onSort,
  notableCount,
  notableOnly,
  onNotableOnly,
}: {
  sort: ComposerPieceSort;
  onSort: (sort: ComposerPieceSort) => void;
  notableCount: number;
  notableOnly: boolean;
  onNotableOnly: (value: boolean) => void;
}) {
  useLocale();
  // 손가락으로 누르는 화면은 칩을 44 로
  const touch = useBreakpoint().density === 'comfortable';
  return (
    <View className="flex-row flex-wrap items-center gap-2">
      {SORTS.map((item) => (
        <Chip
          key={item.key}
          size="sm"
          className={cn(touch && 'h-11 px-4')}
          label={t(item.label)}
          selected={sort === item.key}
          onPress={() => onSort(item.key)}
        />
      ))}
      {notableCount > 0 ? (
        <Chip
          size="sm"
          className={cn(touch && 'h-11 px-4')}
          label={t('대표곡만')}
          count={notableCount}
          leading={<NotableStar size={11} />}
          selected={notableOnly}
          onPress={() => onNotableOnly(!notableOnly)}
        />
      ) : null}
    </View>
  );
}
