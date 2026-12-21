import { CriticQuoteSection, useShownQuotes } from '@/components/shared/critic-quotes';
import { Badge } from '@/components/ui/badge';
import { ExpandableText } from '@/components/ui/expandable-text';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import {
  blockLabel,
  DocBlockBody,
  SECTION_LINES,
  useIntroDoc,
} from '@/features/wiki/components/doc-intro';
import { DocTabs, type DocTab } from '@/features/wiki/components/doc-tabs';
import { msg, t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Composer, ComposerLifePeriod } from '@/types/models';
import { ChevronRightIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

type TabKey = 'life' | 'music' | 'legacy';

const TAB_LABELS: Record<TabKey, string> = {
  life: msg('생애'),
  music: msg('음악'),
  legacy: msg('평판과 영향'),
};

/** 위키 「생애」 칸인지. 문서는 언어마다 따로라 칸 이름도 그 언어로 온다(ko 「생애」, en 「Life」) */
function isLifeTitle(title: string | null): boolean {
  return title === TAB_LABELS.life || title === t(TAB_LABELS.life);
}

/** 「음악 스타일」 낱말. 괄호 안 쉼표(「피아노 독주곡(녹턴, 발라드)」)에서는 나누지 않는다 */
function styleKeywords(style: string | undefined): string[] {
  return (style ?? '')
    .split(/,(?![^()]*\))/)
    .map((keyword) => keyword.trim())
    .filter(Boolean);
}

/**
 * 작곡가 「소개」: 첫 요약, 문서 칸과 평론가의 글.
 * 칸은 데이터 칸(생애·음악·평판과 영향, 데이터가 있는 것만)과 위키 문서의 칸이다. 위키 칸이 있으면 데이터 칸은 시기 표만 남는다.
 * 위키에 「생애」 칸이 있으면 그 칸 안에 시기 카드를 먼저 두고 생애 글을 잇는다.
 * 생애는 생애 시기, 음악은 음악 스타일 낱말, 평판과 영향은 음악사적 영향 글이다.
 * 칸이 하나뿐이면 칸 줄 없이 그 이름을 머리로 단다. 위키 문서는 화면 언어의 것을 읽는다.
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
  const { lead, sections } = useIntroDoc('composers', composer.id);
  const keywords = styleKeywords(composer.style);
  const dataTabs: TabKey[] = [
    periods.length > 0 ? 'life' : null,
    keywords.length > 0 ? 'music' : null,
    composer.influence ? 'legacy' : null,
  ].filter((key): key is TabKey => key !== null);
  // 근거 있는 위키 칸이 있으면 출처 없는 옛 글 칸(음악 낱말·평판과 영향)은 내리고, 시기 표(생애)만
  // 위키에 「생애」 칸이 없을 때 앞에 둔다. 위키 칸은 문서 순서를 지킨다
  const hasWikiLife = sections.some((block) => isLifeTitle(block.title));
  const keptTabs =
    sections.length === 0 ? dataTabs : dataTabs.filter((key) => key === 'life' && !hasWikiLife);
  const tabs: DocTab[] = [
    ...keptTabs.filter((key) => key === 'life').map((key) => ({ key, label: t(TAB_LABELS[key]) })),
    ...sections.map((block) => ({ key: block.key, label: blockLabel(block) })),
    ...keptTabs.filter((key) => key !== 'life').map((key) => ({ key, label: t(TAB_LABELS[key]) })),
  ];
  const [picked, setPicked] = React.useState<string | null>(null);
  const tab = picked && tabs.some((item) => item.key === picked) ? picked : tabs[0]?.key;
  // 이 화면 언어의 인용만 센다(다른 언어 인용만 있으면 인용 칸이 비어 제목만 남는다)
  const hasQuotes = useShownQuotes(composer.quotes).length > 0;
  if (!lead && !composer.bio && tabs.length === 0 && !hasQuotes) return null;

  const section = sections.find((block) => block.key === tab);
  const periodCards =
    periods.length > 0 ? (
      <View className="gap-3">
        {periods.map((period) => (
          <PeriodCard
            key={period.ordinal}
            period={period}
            onOpen={() => onOpenPeriod(period.ordinal)}
          />
        ))}
      </View>
    ) : null;
  // 위키 「생애」 칸이 있으면 시기 카드(시기별 작품으로 가는 길) 밑에 출처 있는 생애 글을 잇는다
  const panel = section ? (
    isLifeTitle(section.title) && periodCards ? (
      <View className="gap-6">
        {periodCards}
        <DocBlockBody key={section.key} block={section} lines={SECTION_LINES} />
      </View>
    ) : (
      <DocBlockBody key={section.key} block={section} lines={SECTION_LINES} />
    )
  ) : tab === 'life' ? (
    periodCards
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
  // 문서를 읽기 전에는 상세의 소개 글(첫 요약의 사본)을 그대로 보인다
  const leadBody = lead ? (
    <DocBlockBody block={lead} lines={5} />
  ) : composer.bio ? (
    <ExpandableText text={composer.bio} lines={5} variant="body" className="text-foreground" />
  ) : null;

  return (
    <View>
      <Text variant="title3" className="mb-3.5">
        {t('소개')}
      </Text>
      {leadBody}
      {tabs.length > 1 ? (
        <DocTabs
          tabs={tabs}
          value={tab}
          wide={wide}
          onChange={setPicked}
          className={leadBody ? 'mt-5' : undefined}
        />
      ) : tabs.length === 1 ? (
        <Text variant="headline" className={cn('mb-3', leadBody && 'mt-6')}>
          {tabs[0].label}
        </Text>
      ) : null}
      {panel}
      <CriticQuoteSection quotes={composer.quotes} title={t('평론가의 글')} className="mt-8" />
    </View>
  );
}

/** 생애 시기 하나: 이름·연도·「이 시기 작품 N곡 >」, 아래 사실 한 줄 */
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
            className="native:active:opacity-60 ml-auto min-h-11 flex-row items-center gap-0.5 web:transition-opacity web:hover:opacity-80">
            <Text className="text-label font-semibold text-foreground-muted">
              {t('이 시기 작품 {count}곡', { count: period.count })}
            </Text>
            <Icon as={ChevronRightIcon} size={14} className="text-foreground-subtle" />
          </Pressable>
        ) : (
          <View className="min-h-11" />
        )}
      </View>
      <Text className="pb-1 text-body-sm leading-[23px] text-foreground">{period.summary}</Text>
    </View>
  );
}
