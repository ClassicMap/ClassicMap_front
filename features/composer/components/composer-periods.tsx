import {
  ListControls,
  PagedList,
  RetryRow,
  Rows,
  RowsSkeleton,
  StarCount,
  type WorkListProps,
} from '@/features/composer/components/composer-work-rows';
import { Chip } from '@/components/ui/chip';
import { MoreLink } from '@/components/ui/more-link';
import { Text } from '@/components/ui/text';
import { ScrollView } from '@/components/ui/scroll-view';
import { useComposerPieces } from '@/lib/query/hooks/use-pieces';
import { formatNumber, t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ComposerLifePeriod, ComposerPieceSort } from '@/types/models';
import * as React from 'react';
import { View } from 'react-native';

/** 「시기별」 보기에서 고른 칸. 'all' 은 시기마다 미리보기 */
export type PeriodKey = number | 'all';

/** 전체 보기에서 시기마다 보이는 작품 수(갈래 미리보기와 같다) */
const PREVIEW_SIZE = 5;

/** 연도 범위(양 끝 포함) */
function yearRange(period: ComposerLifePeriod): string {
  return `${period.startYear}–${period.endYear}`;
}

/**
 * 시기 칩: 전체, 시기 순서대로. 작품이 없는 시기는 칩을 그리지 않는다(고른 칩은 남긴다).
 * 검색 중이면 시기마다 결과 수를 보이고 0 이면 흐리게 둔다
 */
export function PeriodChips({
  periods,
  total,
  value,
  resultCounts,
  onChange,
  tall,
}: {
  /** 좁은 화면: 누르는 곳 44 */
  tall: boolean;
  periods: readonly ComposerLifePeriod[];
  total: number;
  value: PeriodKey;
  resultCounts: { total: number; byPeriod: ReadonlyMap<number, number> } | null;
  onChange: (next: PeriodKey) => void;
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
      {periods
        .filter((period) => resultCounts || period.count > 0 || value === period.ordinal)
        .map((period) => {
          const count = resultCounts
            ? (resultCounts.byPeriod.get(period.ordinal) ?? 0)
            : period.count;
          return (
            <Chip
              key={period.ordinal}
              label={period.name}
              count={count}
              selected={value === period.ordinal}
              onPress={() => onChange(period.ordinal)}
              className={cn(
                tall && 'h-11 px-4',
                count === 0 && value !== period.ordinal && 'opacity-40'
              )}
            />
          );
        })}
    </ScrollView>
  );
}

/** 시기 머리: 이름·연도 범위·대표곡 수, 오른쪽 작품 수, 아래 사실 한 줄 */
function PeriodHeader({ period, showCount }: { period: ComposerLifePeriod; showCount: boolean }) {
  useLocale();
  return (
    <View className="gap-1">
      <View className="flex-row items-center justify-between gap-3">
        <View className="min-w-0 flex-1 flex-row flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <Text className="text-body font-semibold text-foreground">{period.name}</Text>
          <Text variant="caption" className="tabular-nums">
            {yearRange(period)}
          </Text>
          {period.notableCount > 0 ? <StarCount count={period.notableCount} /> : null}
        </View>
        {showCount ? (
          <Text variant="caption" className="tabular-nums">
            {t('{n}곡', { count: period.count, n: formatNumber(period.count) })}
          </Text>
        ) : null}
      </View>
      <Text variant="bodySm" className="text-foreground-muted">
        {period.summary}
      </Text>
    </View>
  );
}

/** 전체 보기: 시기마다 머리와 대표 작품 5곡, 맨 끝에 접어 둔 시기 미상 */
export function PeriodPreviews({
  periods,
  unknownCount,
  onOpen,
  ...props
}: WorkListProps & {
  periods: readonly ComposerLifePeriod[];
  unknownCount: number;
  onOpen: (ordinal: number) => void;
}) {
  useLocale();
  return (
    <View className="gap-8">
      {periods
        .filter((period) => period.count > 0)
        .map((period) => (
          <PeriodPreview
            key={period.ordinal}
            {...props}
            period={period}
            onOpen={() => onOpen(period.ordinal)}
          />
        ))}
      {unknownCount > 0 ? <UnknownPeriod {...props} count={unknownCount} /> : null}
    </View>
  );
}

function PeriodPreview({
  period,
  onOpen,
  ...props
}: WorkListProps & { period: ComposerLifePeriod; onOpen: () => void }) {
  useLocale();
  // 그 시기의 대표 작품: 대표곡 → 손본 작품 → 유명도 순(갈래 미리보기와 같은 정렬)
  const query = useComposerPieces(
    props.composerId,
    { period: period.ordinal, sort: 'notable' },
    { pageSize: PREVIEW_SIZE }
  );
  const pieces = query.data?.pages[0] ?? [];
  return (
    <View className="gap-2">
      <PeriodHeader period={period} showCount />
      {query.isLoading ? (
        <RowsSkeleton count={Math.min(period.count, PREVIEW_SIZE)} />
      ) : query.isError ? (
        <RetryRow
          message={t('{name} 작품을 불러오지 못했습니다. 다시 시도해 주세요.', {
            name: period.name,
          })}
          onRetry={() => query.refetch()}
        />
      ) : (
        <Rows pieces={pieces} {...props} />
      )}
      {period.count > PREVIEW_SIZE ? (
        <MoreLink
          label={t('{n}곡 모두 보기', {
            count: period.count,
            n: formatNumber(period.count),
          })}
          onPress={onOpen}
        />
      ) : null}
    </View>
  );
}

/** 시기 미상: 작곡 연도가 없거나 어느 시기에도 들지 않는 작품. 처음엔 접어 둔다 */
function UnknownPeriod({ count, ...props }: WorkListProps & { count: number }) {
  useLocale();
  const [open, setOpen] = React.useState(false);
  return (
    <View className="gap-2">
      <View className="gap-1">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="text-body font-semibold text-foreground">{t('시기 미상')}</Text>
          <Text variant="caption" className="tabular-nums">
            {t('{n}곡', { count, n: formatNumber(count) })}
          </Text>
        </View>
        <Text variant="bodySm" className="text-foreground-muted">
          {t('작곡 연도를 모르거나 위 시기 밖에 쓴 작품이에요.')}
        </Text>
      </View>
      {open ? (
        <PagedList
          {...props}
          filter={{ period: 'unknown', sort: 'catalogue' }}
          onCollapse={() => setOpen(false)}
        />
      ) : (
        <MoreLink
          label={t('{n}곡 펼치기', { count, n: formatNumber(count) })}
          onPress={() => setOpen(true)}
        />
      )}
    </View>
  );
}

/** 시기 하나: 머리, 정렬·대표곡만, 그 시기 작품 전체(페이지로 받는다) */
export function PeriodView({
  period,
  sort,
  onSort,
  notableOnly,
  onNotableOnly,
  ...props
}: WorkListProps & {
  period: ComposerLifePeriod;
  sort: ComposerPieceSort;
  onSort: (sort: ComposerPieceSort) => void;
  notableOnly: boolean;
  onNotableOnly: (value: boolean) => void;
}) {
  useLocale();
  if (period.count === 0) {
    return (
      <View className="gap-4">
        <PeriodHeader period={period} showCount={false} />
        <Text variant="bodySm" className="text-foreground-muted">
          {t('이 시기에 쓴 것으로 연도가 적힌 작품이 아직 없습니다.')}
        </Text>
      </View>
    );
  }
  return (
    <View className="gap-4">
      <PeriodHeader period={period} showCount={false} />
      <ListControls
        sort={sort}
        onSort={onSort}
        notableCount={period.notableCount}
        notableOnly={notableOnly}
        onNotableOnly={onNotableOnly}
      />
      <PagedList
        {...props}
        filter={{ period: period.ordinal, sort, notable: notableOnly || undefined }}
      />
    </View>
  );
}
