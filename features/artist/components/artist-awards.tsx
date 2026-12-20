import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { MoreLink } from '@/components/ui/more-link';
import { Text } from '@/components/ui/text';
import {
  awardSource,
  shownCategory,
  shownNotes,
  shownRanking,
} from '@/features/artist/lib/award-display';
import { type AwardGroup, groupAwards } from '@/features/artist/lib/award-groups';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ArtistAward } from '@/types/models';
import { ChevronDownIcon, ChevronUpIcon, ExternalLinkIcon } from 'lucide-react-native';
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';

/** 묶음이 이보다 많으면 처음엔 앞의 INITIAL_GROUPS 개만 보인다 */
const COLLAPSE_OVER = 8;
const INITIAL_GROUPS = 6;

function joined(parts: (string | undefined | null)[]): string {
  return parts.filter((part): part is string => Boolean(part && part.trim())).join(' · ');
}

function yearsLabel(group: AwardGroup): string | null {
  if (!group.yearRange) return null;
  const { from, to } = group.yearRange;
  return from === to ? from : `${from}–${to}`;
}

/** 연주자 상세의 수상 칸. 같은 상을 한 묶음으로 접어 두고, 누르면 연도별 줄을 펼친다 */
function ArtistAwards({ awards }: { awards: readonly ArtistAward[] }) {
  useLocale();
  const groups = React.useMemo(() => groupAwards(awards), [awards]);
  const [showAll, setShowAll] = React.useState(false);
  const [open, setOpen] = React.useState<ReadonlySet<string>>(() => new Set());

  if (groups.length === 0) return null;

  const collapsible = groups.length > COLLAPSE_OVER;
  const shown = collapsible && !showAll ? groups.slice(0, INITIAL_GROUPS) : groups;
  const hidden = groups.length - INITIAL_GROUPS;

  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <View>
      <Text variant="headline" className="mb-3">
        {t('수상')}
      </Text>
      <View>
        {shown.map((group, index) =>
          group.awards.length === 1 ? (
            <SingleAward key={group.key} group={group} first={index === 0} />
          ) : (
            <AwardGroupRow
              key={group.key}
              group={group}
              first={index === 0}
              expanded={open.has(group.key)}
              onToggle={() => toggle(group.key)}
            />
          )
        )}
      </View>
      {collapsible ? (
        <MoreLink
          label={showAll ? t('접기') : t('수상 {count}개 더 보기', { count: hidden })}
          collapse={showAll}
          onPress={() => setShowAll((value) => !value)}
        />
      ) : null}
    </View>
  );
}

/** 수상 줄 오른쪽의 작은 「출처」 링크. 근거 주소가 있는 줄에만 보인다 */
function AwardSourceLink({ award, awardName }: { award: ArtistAward; awardName: string }) {
  useLocale();
  const source = awardSource(award, awardName);
  if (!source) return null;
  return (
    <Pressable
      onPress={() => void Linking.openURL(source.url).catch(() => undefined)}
      accessibilityRole="link"
      accessibilityLabel={source.label}
      hitSlop={8}
      // 줄 높이는 그대로 두고 누르는 칸만 44 로 넓힌다
      className="native:active:opacity-60 -mx-2 -my-3.5 shrink-0 flex-row items-center gap-0.5 self-start px-2 pb-3.5 pt-4 web:hover:opacity-80">
      <Text variant="micro" className="text-foreground-subtle">
        {t('출처')}
      </Text>
      <Icon as={ExternalLinkIcon} size={10} className="text-foreground-subtle" />
    </Pressable>
  );
}

function SingleAward({ group, first }: { group: AwardGroup; first: boolean }) {
  const { locale } = useLocale();
  const award = group.awards[0];
  const notes = shownNotes(award.notes);
  return (
    <View className={cn('flex-row gap-3 py-3', !first && 'border-t border-border')}>
      <View className="min-w-0 flex-1">
        <Text className="text-body-sm font-semibold text-foreground">{group.name}</Text>
        <Text variant="caption" className="mt-0.5">
          {joined([
            award.year,
            shownRanking(award.ranking, award.awardType, locale),
            shownCategory(award, locale),
          ])}
        </Text>
        {notes ? (
          <Text variant="micro" numberOfLines={2} className="mt-0.5">
            {notes}
          </Text>
        ) : null}
      </View>
      <AwardSourceLink award={award} awardName={group.name} />
    </View>
  );
}

function AwardGroupRow({
  group,
  first,
  expanded,
  onToggle,
}: {
  group: AwardGroup;
  first: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { locale } = useLocale();
  const bestLabel = shownRanking(group.bestRanking, 'Competition', locale);
  const best = bestLabel ? t('최고 {ranking}', { ranking: bestLabel }) : null;
  return (
    <View className={cn(!first && 'border-t border-border')}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        aria-expanded={expanded}
        className="native:active:opacity-60 flex-row items-center gap-3 py-3 web:transition-opacity web:hover:opacity-80">
        <View className="min-w-0 flex-1">
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text className="shrink text-body-sm font-semibold text-foreground">{group.name}</Text>
            <Badge tone="accent" label={t('{count}회', { count: group.awards.length })} />
          </View>
          <Text variant="caption" className="mt-0.5">
            {joined([yearsLabel(group), best])}
          </Text>
        </View>
        <Icon
          as={expanded ? ChevronUpIcon : ChevronDownIcon}
          size={16}
          className="text-foreground-subtle"
        />
      </Pressable>
      {expanded ? (
        <View className="mb-3 gap-2.5 border-l border-border pl-3">
          {group.awards.map((award) => {
            const detail = joined([
              shownCategory(award, locale),
              shownRanking(award.ranking, award.awardType, locale),
            ]);
            const notes = shownNotes(award.notes);
            return (
              <View key={award.id} className="flex-row gap-3">
                <Text variant="mono" className="w-11 pt-0.5 text-foreground-muted">
                  {award.year}
                </Text>
                <View className="min-w-0 flex-1">
                  {detail ? (
                    <Text variant="bodySm" className="text-foreground">
                      {detail}
                    </Text>
                  ) : null}
                  {notes ? (
                    <Text variant="caption" className={cn(detail && 'mt-0.5')}>
                      {notes}
                    </Text>
                  ) : null}
                </View>
                <AwardSourceLink award={award} awardName={group.name} />
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

export { ArtistAwards };
