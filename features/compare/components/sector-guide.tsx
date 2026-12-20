import { CriticQuoteItem, useShownQuotes } from '@/components/shared/critic-quotes';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { isArrangementSector } from '@/lib/data/comparison';
import { t, useLocale } from '@/lib/i18n';
import type { ComparisonSector, CriticQuote } from '@/types/models';
import { cn } from '@/lib/utils';
import { ChevronRightIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

/** 구간 칩 뒤에 붙는 편곡 표. 해석 비교 구간과 섞이지 않게 한다 */
export function SectorTypeBadge({ sector }: { sector: Pick<ComparisonSector, 'sectorType'> }) {
  useLocale();
  return isArrangementSector(sector) ? (
    <Badge tone="accent" label={t('편곡')} className="self-center" />
  ) : null;
}

/** 처음 보이는 인용 수. 넓으면 한 줄에 셋, 좁으면 하나 */
const WIDE_COLUMNS = 3;
const NARROW_SHOWN = 1;

interface SectorQuoteGuideProps {
  /** 이 구간과 작품에 붙은 인용(구간 것 먼저). 화면 언어와 같은 원문만 보인다 */
  quotes: readonly CriticQuote[];
  /** 넓은 화면: 인용을 한 줄에 셋씩 나란히 */
  wide: boolean;
  className?: string;
}

/**
 * 고른 구간의 감상 가이드: 허락받은 평론 인용을 인용 블록과 출처 줄로 보인다.
 * 넓으면 셋을 나란히, 좁으면 하나만 보이고 나머지는 「인용 N개 더」로 펼친다. 인용이 없으면 그리지 않는다.
 * 구간이 바뀌면 접힌 상태로 돌아가도록 쓰는 쪽이 구간 id 를 key 로 준다
 */
export function SectorQuoteGuide({ quotes, wide, className }: SectorQuoteGuideProps) {
  useLocale();
  const [expanded, setExpanded] = React.useState(false);
  const shown = useShownQuotes(quotes);
  if (shown.length === 0) return null;

  const limit = wide ? WIDE_COLUMNS : NARROW_SHOWN;
  const visible = expanded ? shown : shown.slice(0, limit);
  const hidden = shown.length - limit;
  const rows = wide ? chunk(visible, WIDE_COLUMNS) : visible.map((quote) => [quote]);

  return (
    <View
      className={cn('gap-4 rounded-xl bg-surface-1', wide ? 'px-[22px] py-5' : 'p-4', className)}>
      {rows.map((row) => (
        <View key={row.map((quote) => quote.id).join('-')} className="flex-row gap-7">
          {row.map((quote) => (
            <CriticQuoteItem
              key={quote.id}
              quote={quote}
              className="min-w-0 flex-1 border-primary"
            />
          ))}
          {/* 마지막 줄이 덜 차도 인용 한 개가 줄 전체로 늘어나지 않게 빈 칸을 둔다 */}
          {wide
            ? Array.from({ length: WIDE_COLUMNS - row.length }, (_, index) => (
                <View key={`empty-${index}`} className="flex-1" />
              ))
            : null}
        </View>
      ))}
      {hidden > 0 ? (
        <Pressable
          onPress={() => setExpanded((value) => !value)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          className={cn(
            'native:active:opacity-60 flex-row items-center gap-0.5 self-start web:hover:opacity-80',
            !wide && 'min-h-11'
          )}>
          <Text className="text-label font-semibold text-foreground-muted">
            {expanded ? t('접기') : t('인용 {count}개 더', { count: hidden })}
          </Text>
          {expanded ? null : (
            <Icon as={ChevronRightIcon} size={14} className="text-foreground-muted" />
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    rows.push(items.slice(index, index + size));
  }
  return rows;
}
