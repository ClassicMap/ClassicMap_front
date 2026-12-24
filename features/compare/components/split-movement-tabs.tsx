import { Faces } from '@/features/compare/components/compare-catalog';
import type { SplitSection } from '@/features/compare/hooks/use-split-movement';
import { useRepertoireIds } from '@/features/library/hooks/use-repertoire-ids';
import { repertoireFirst } from '@/features/library/lib/library';
import { Text } from '@/components/ui/text';
import { useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { Pressable, View } from 'react-native';

/**
 * 같은 악장이 연주자별로 갈린 구간들(카덴차 두 판 등). 구간마다 누가 쳤는지 얼굴과 이름을 함께 보여,
 * 아래 카드에 없는 연주자가 어디에 있는지 바로 알 수 있게 한다. 누르면 그 구간으로 바뀐다
 */
export function SplitMovementTabs({
  sections,
  activeSectorId,
  variant,
  onSelect,
}: {
  sections: readonly SplitSection[];
  activeSectorId?: number;
  variant: 'wide' | 'narrow';
  onSelect: (sectorId: number) => void;
}) {
  useLocale();
  const repertoire = useRepertoireIds();
  const wide = variant === 'wide';
  if (sections.length === 0) return null;
  return (
    <View className={cn('mt-4', wide ? 'flex-row flex-wrap gap-3' : 'gap-2')}>
      {sections.map(({ sector, performers: received }) => {
        const selected = sector.id === activeSectorId;
        // 아래 카드와 같은 차례: 레퍼토리에 담은 연주자부터
        const performers = repertoireFirst(received, (performer) =>
          repertoire.artists.has(performer.artistId)
        );
        const names = performers.map((performer) => performer.artistName).join(', ');
        return (
          <Pressable
            key={sector.id}
            onPress={() => onSelect(sector.id)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${sector.sectorName}, ${names}`}
            className={cn(
              'flex-row items-center gap-3 rounded-lg border px-3.5 py-2.5',
              wide && 'min-w-[300px] max-w-[520px] flex-1',
              selected ? 'border-primary bg-primary-muted' : 'border-border web:hover:bg-surface-2'
            )}>
            <Faces
              performers={performers}
              highlightIds={repertoire.artists}
              max={6}
              size={wide ? 30 : 28}
            />
            <View className="min-w-0 flex-1">
              <Text
                numberOfLines={1}
                className={cn(
                  'text-body-sm font-semibold',
                  selected ? 'text-foreground' : 'text-foreground-muted'
                )}>
                {sector.sectorName}
              </Text>
              <Text
                numberOfLines={wide ? 1 : 2}
                variant="caption"
                className={cn(!wide && 'text-label', selected && 'text-foreground-muted')}>
                {names}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
