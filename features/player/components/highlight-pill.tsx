import type { MovementView } from '@/features/player/hooks/use-movement-view';
import { useHighlightNotice } from '@/features/player/hooks/use-highlight-notice';
import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { View } from 'react-native';

/**
 * 「하이라이트 · 3악장 - 클라이맥스」 알약. 듣다가 하이라이트에 들어오면 잠깐 뜬다.
 * 넓은 화면은 재생 바 위에 떠 있고, 좁은 화면은 악장 막대 아래에 둔다. `reserve` 면 알약이 없는 동안에도
 * 자리를 남겨 아래 목록이 들썩이지 않게 한다
 */
export function HighlightPill({
  view,
  reserve = false,
  className,
}: {
  view: MovementView;
  reserve?: boolean;
  className?: string;
}) {
  useLocale();
  const { notice, possible } = useHighlightNotice(view);
  if (!notice) return reserve && possible ? <View className={cn('h-7', className)} /> : null;
  return (
    <View
      key={notice.sectorId}
      accessibilityLiveRegion="polite"
      className={cn(
        'cm-rise h-7 max-w-full flex-row items-center gap-2 self-start rounded-full bg-foreground px-3',
        className
      )}>
      <View className="size-3.5 items-center justify-center rounded-full bg-primary/35">
        <View className="size-2 rounded-full bg-primary" />
      </View>
      <Text numberOfLines={1} className="min-w-0 shrink text-label font-semibold text-background">
        {t('하이라이트 · {name}', { name: notice.name })}
      </Text>
    </View>
  );
}
