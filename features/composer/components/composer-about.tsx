import { CriticQuoteSection, useShownQuotes } from '@/components/shared/critic-quotes';
import { Badge } from '@/components/ui/badge';
import { Chip } from '@/components/ui/chip';
import { ExpandableText } from '@/components/ui/expandable-text';
import { ScrollView } from '@/components/ui/scroll-view';
import { Text } from '@/components/ui/text';
import { msg, t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Composer, ComposerLifePeriod } from '@/types/models';
import * as React from 'react';
import { Pressable, View } from 'react-native';

type TabKey = 'life' | 'music' | 'legacy';

const TAB_LABELS: Record<TabKey, string> = {
  life: msg('생애'),
  music: msg('음악'),
  legacy: msg('평판과 영향'),
};

/** 「음악 스타일」 낱말. 괄호 안 쉼표(「피아노 독주곡(녹턴, 발라드)」)에서는 나누지 않는다 */
function styleKeywords(style: string | undefined): string[] {
  return (style ?? '')
    .split(/,(?![^()]*\))/)
    .map((keyword) => keyword.trim())
    .filter(Boolean);
}

/**
 * 작곡가 「소개」: 소개 글 아래 문서 칸(생애·음악·평판과 영향)과 평론가의 글.
 * 칸은 데이터가 있는 것만 그린다. 생애는 생애 시기, 음악은 음악 스타일 낱말, 평판과 영향은 음악사적 영향 글이다.
 * 칸이 하나뿐이면 칸 줄 없이 그 이름을 머리로 단다.
 */
export function ComposerAbout({
  composer,
  periods,
  wide,
  onOpenPeriod,
}: {
  composer: Composer;
  periods: readonly ComposerLifePeriod[];
  wide: boolean;
  /** 「이 시기 작품 N곡」: 작품 목록을 그 시기로 펼친다 */
  onOpenPeriod: (ordinal: number) => void;
}) {
  useLocale();
  const keywords = styleKeywords(composer.style);
  const tabs: TabKey[] = [
    periods.length > 0 ? 'life' : null,
    keywords.length > 0 ? 'music' : null,
    composer.influence ? 'legacy' : null,
  ].filter((key): key is TabKey => key !== null);
  const [picked, setPicked] = React.useState<TabKey | null>(null);
  const tab = picked && tabs.includes(picked) ? picked : tabs[0];
  // 이 화면 언어의 인용만 센다(다른 언어 인용만 있으면 인용 칸이 비어 제목만 남는다)
  const hasQuotes = useShownQuotes(composer.quotes).length > 0;
  if (!composer.bio && tabs.length === 0 && !hasQuotes) return null;

  const panel =
    tab === 'life' ? (
      <View className="gap-3">
        {periods.map((period) => (
          <PeriodCard
            key={period.ordinal}
            period={period}
            onOpen={() => onOpenPeriod(period.ordinal)}
          />
        ))}
      </View>
    ) : tab === 'music' ? (
      <View className="flex-row flex-wrap gap-1.5">
        {keywords.map((keyword) => (
          <Badge key={keyword} tone="outline" label={keyword} className="px-2 py-1" />
        ))}
      </View>
    ) : tab === 'legacy' && composer.influence ? (
      <ExpandableText
        text={composer.influence}
        lines={6}
        variant="body"
        className="text-foreground"
      />
    ) : null;

  return (
    <View>
      <Text variant="title3" className="mb-3.5">
        {t('소개')}
      </Text>
      {composer.bio ? (
        <ExpandableText text={composer.bio} lines={5} variant="body" className="text-foreground" />
      ) : null}
      {tabs.length > 1 ? (
        <DocTabs
          tabs={tabs}
          value={tab}
          wide={wide}
          onChange={setPicked}
          className={composer.bio ? 'mt-5' : undefined}
        />
      ) : tabs.length === 1 ? (
        <Text variant="headline" className={cn('mb-3', composer.bio && 'mt-6')}>
          {t(TAB_LABELS[tabs[0]])}
        </Text>
      ) : null}
      {panel}
      <CriticQuoteSection quotes={composer.quotes} title={t('평론가의 글')} className="mt-8" />
    </View>
  );
}

/** 넓은 화면은 밑줄 칸, 좁은 화면은 44 높이 알약 칸을 가로로 넘긴다(Composer·ComposerPhone 보드) */
function DocTabs({
  tabs,
  value,
  wide,
  onChange,
  className,
}: {
  tabs: readonly TabKey[];
  value: TabKey | undefined;
  wide: boolean;
  onChange: (tab: TabKey) => void;
  className?: string;
}) {
  useLocale();
  if (wide) {
    return (
      <View
        accessibilityRole="tablist"
        accessibilityLabel={t('문서 칸')}
        className={cn('mb-5 flex-row gap-6 border-b border-border', className)}>
        {tabs.map((key) => {
          const selected = key === value;
          return (
            <Pressable
              key={key}
              onPress={() => onChange(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              className={cn(
                '-mb-px border-b-2 pb-3 web:transition-colors',
                selected ? 'border-foreground' : 'border-transparent web:hover:border-border-strong'
              )}>
              <Text
                className={cn(
                  'text-body',
                  selected ? 'font-semibold text-foreground' : 'font-medium text-foreground-muted'
                )}>
                {t(TAB_LABELS[key])}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      className={cn('-mx-4 mb-4', className)}
      contentContainerClassName="gap-2 px-4">
      {tabs.map((key) => (
        <Chip
          key={key}
          label={t(TAB_LABELS[key])}
          selected={key === value}
          onPress={() => onChange(key)}
          accessibilityRole="tab"
          className="h-11 px-4"
        />
      ))}
    </ScrollView>
  );
}

/** 생애 시기 하나: 이름·연도·「이 시기 작품 N곡 ›」, 아래 사실 한 줄 */
function PeriodCard({ period, onOpen }: { period: ComposerLifePeriod; onOpen: () => void }) {
  useLocale();
  return (
    <View className="rounded-xl border border-border bg-surface-1 px-3.5 py-2.5">
      <View className="flex-row flex-wrap items-center gap-x-2">
        <Text className="text-headline text-foreground">{period.name}</Text>
        <Text className="text-label tabular-nums text-primary">
          {`${period.startYear}–${period.endYear}`}
        </Text>
        {period.count > 0 ? (
          <Pressable
            onPress={onOpen}
            accessibilityRole="button"
            className="native:active:opacity-60 ml-auto min-h-11 justify-center web:hover:opacity-80">
            <Text className="text-label font-semibold text-foreground-muted">
              {t('이 시기 작품 {count}곡 ›', { count: period.count })}
            </Text>
          </Pressable>
        ) : (
          <View className="min-h-11" />
        )}
      </View>
      <Text className="pb-1 text-body-sm leading-[23px] text-foreground">{period.summary}</Text>
    </View>
  );
}
