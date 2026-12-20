import { CriticQuoteItem, useShownQuotes } from '@/components/shared/critic-quotes';
import { Badge } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
import { isArrangementSector, splitEmphasis } from '@/lib/data/comparison';
import { t, useLocale } from '@/lib/i18n';
import type { ComparisonSector, CriticQuote } from '@/types/models';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { Pressable, View } from 'react-native';

/** 접힌 안내에서 더 보기를 내는 길이. 두 줄을 넘길 만한 문장만 접는다 */
const COLLAPSE_MIN_LENGTH = 70;

/** 구간 칩 뒤에 붙는 편곡 표. 해석 비교 구간과 섞이지 않게 한다 */
export function SectorTypeBadge({ sector }: { sector: Pick<ComparisonSector, 'sectorType'> }) {
  useLocale();
  return isArrangementSector(sector) ? (
    <Badge tone="accent" label={t('편곡')} className="self-center" />
  ) : null;
}

interface SectorGuideProps {
  sector: Pick<ComparisonSector, 'id' | 'sectorType' | 'description'>;
  /** 두 줄만 보여 주고 더 보기로 펼친다 (모바일, 크게 보기) */
  collapsible?: boolean;
  /** 안내 아래에 붙는 줄 (추천 비교) */
  footer?: React.ReactNode;
  /** 이 구간과 작품에 붙은 해설 인용(구간 것 먼저). 접힌 상태에서는 첫 인용만 보인다 */
  quotes?: readonly CriticQuote[];
  className?: string;
}

/**
 * 고른 구간의 듣기 안내. 설명도 추천 비교도 없는 해석 비교 구간은 아무것도 그리지 않는다.
 * 편곡 비교 구간은 설명이 없어도 무엇을 견주는 자리인지 밝힌다.
 */
export function SectorGuide({
  sector,
  collapsible = false,
  footer,
  quotes,
  className,
}: SectorGuideProps) {
  useLocale();
  const [expanded, setExpanded] = React.useState(false);
  React.useEffect(() => setExpanded(false), [sector.id]);

  const shownQuotes = useShownQuotes(quotes);
  const arrangement = isArrangementSector(sector);
  const description = sector.description;
  if (!description && !arrangement && !footer && shownQuotes.length === 0) return null;

  const canCollapse =
    collapsible &&
    ((description !== null && description.length > COLLAPSE_MIN_LENGTH) || shownQuotes.length > 1);
  const collapsed = canCollapse && !expanded;
  const visibleQuotes = collapsed ? shownQuotes.slice(0, 1) : shownQuotes;

  return (
    <View className={cn('gap-1 rounded-lg bg-surface-2 px-4 py-3', className)}>
      <Text className="text-micro text-primary">
        {arrangement ? t('편곡 비교 · 같은 작품을 다른 편성으로 들어요') : t('이 구간 듣기')}
      </Text>
      {description ? (
        // 상자는 화면 폭을 따라가도 글줄은 읽기 좋은 길이에서 끊는다
        <Text
          numberOfLines={collapsed ? 2 : undefined}
          className="max-w-[72ch] text-body-sm text-foreground">
          {splitEmphasis(description).map((segment, index) =>
            segment.strong ? (
              <Text key={index} className="font-semibold text-foreground">
                {segment.text}
              </Text>
            ) : (
              segment.text
            )
          )}
        </Text>
      ) : null}
      {visibleQuotes.length > 0 ? (
        <View className="mt-2 gap-3">
          <Text className="text-micro text-primary">{t('해설')}</Text>
          {visibleQuotes.map((quote) => (
            <CriticQuoteItem key={quote.id} quote={quote} />
          ))}
        </View>
      ) : null}
      {canCollapse ? (
        <Pressable
          onPress={() => setExpanded((value) => !value)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          hitSlop={8}
          className="self-start">
          <Text className="text-caption font-semibold text-primary">
            {expanded ? t('접기') : t('더 보기')}
          </Text>
        </Pressable>
      ) : null}
      {footer}
    </View>
  );
}
