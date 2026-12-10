import { movementName } from '@/features/player/lib/movement-name';
import { useActiveGuide, useGuideMoments } from '@/features/player/hooks/use-listening-guide';
import type { MovementView } from '@/features/player/hooks/use-movement-view';
import { Text } from '@/components/ui/text';
import { relocalize, t, useLocale } from '@/lib/i18n';
import { useComparePlayer } from '@/lib/player/compare-player-store';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { View } from 'react-native';

/**
 * 「지금 들을 곳 · 절정」 알약. 노트의 들을 곳 1초 전부터 다음 지점 직전까지(길어야 12초) 뜬다.
 * 넓은 화면은 재생바 위에 떠서 연주자·악장을 함께 적고, 좁은 화면은 악장 막대 아래에 연주자만 적는다.
 * `reserve` 면 안내가 없는 동안에도 자리를 남겨 아래 목록이 들썩이지 않게 한다
 */
export function GuidePill({
  view,
  detail,
  reserve = false,
  className,
}: {
  view: MovementView;
  detail: 'artist' | 'artist-movement';
  reserve?: boolean;
  className?: string;
}) {
  const { locale } = useLocale();
  const moments = useGuideMoments();
  const active = useActiveGuide();
  const stored = useComparePlayer((state) => state.current);
  const current = React.useMemo(() => (stored ? relocalize(stored) : stored), [stored, locale]);
  if (!active || !current) {
    return reserve && moments.length > 0 ? <View className={cn('h-7', className)} /> : null;
  }
  const part = view.range.part;
  const note =
    detail === 'artist-movement' && part
      ? `${current.artistName} · ${movementName(part, locale)}`
      : current.artistName;
  return (
    <View
      key={active.moment.atMs}
      accessibilityLiveRegion="polite"
      className={cn(
        'cm-rise h-7 max-w-full flex-row items-center gap-2 self-start rounded-full bg-foreground px-3',
        className
      )}>
      {/* 좁으면 연주자·악장 쪽을 먼저 줄이고, 그래도 넘치면 들을 곳 이름도 말줄임한다 */}
      <View className="size-3.5 items-center justify-center rounded-full bg-primary/35">
        <View className="size-2 rounded-full bg-primary" />
      </View>
      <Text
        numberOfLines={1}
        className="min-w-0 text-label font-semibold text-background"
        style={{ flexShrink: 1 }}>
        {t('지금 들을 곳 · {label}', { label: active.moment.label })}
      </Text>
      {/* 연주자·악장이 먼저 줄도록 줄어드는 몫을 크게 준다 */}
      <Text
        numberOfLines={1}
        className="min-w-0 text-caption text-background/70"
        style={{ flexShrink: 1000 }}>
        {note}
      </Text>
    </View>
  );
}
