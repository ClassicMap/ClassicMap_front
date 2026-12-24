import type { MovementView } from '@/features/player/hooks/use-movement-view';
import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import { comparePlayer } from '@/lib/player/compare-player-store';
import { partNumber } from '@/lib/player/movement-view';
import { movementName } from '@/features/player/lib/movement-name';
import { cn } from '@/lib/utils';
import type { MediaPart } from '@/types/models';
import * as React from 'react';
import { Pressable, View } from 'react-native';

/** 칩을 다 늘어놓을 악장 수. 넘으면 지금 악장 칩 하나만 둔다 */
const MAX_CHIPS = 6;

const CHIP_BOX = { sm: 'h-5 min-w-6 px-1.5', md: 'h-7 min-w-8 px-2.5', lg: 'h-11 min-w-11 px-4' };
const CHIP_TEXT = { sm: 'text-[10px] leading-3', md: 'text-label', lg: 'text-body-sm' };

/**
 * 악장 칩(I·II·III·IV). 지금 악장은 금색으로 채우고, 누르면 그 악장 처음으로 간다(원본 파일로 들을 때만 보인다).
 * 앞 악장에서 쉼 없이 들어오는 악장은 테두리를 점선으로 둔다
 */
export function MovementChips({
  view,
  size = 'sm',
  currentOnly = false,
  onVideo = false,
  className,
}: {
  view: MovementView;
  /** lg: 폰 비교 화면의 누르는 칩(44) */
  size?: 'sm' | 'md' | 'lg';
  /** 지금 악장 칩 하나만(재생바 가운데 칸이 좁을 때) */
  currentOnly?: boolean;
  /** 영상 위(어두운 바탕)에 놓이는지 */
  onVideo?: boolean;
  className?: string;
}) {
  const { locale } = useLocale();
  const currentId = view.range.part?.partId ?? null;
  if (view.parts.length < 2 || currentId === null) return null;
  const shown =
    currentOnly || view.parts.length > MAX_CHIPS
      ? view.parts.filter((part) => part.partId === currentId)
      : view.parts;
  return (
    <View className={cn('flex-row items-center', size === 'lg' ? 'gap-2' : 'gap-1', className)}>
      {shown.map((part) => {
        const index = view.parts.indexOf(part);
        const selected = part.partId === currentId;
        const name = movementName(part, locale) || partNumber(part, index);
        return (
          <Pressable
            key={part.partId}
            onPress={() => comparePlayer.seekToSource(part.startMs / 1000)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={t('{name} 처음부터 듣기', { name })}
            className={cn(
              'items-center justify-center rounded-full border',
              CHIP_BOX[size],
              part.attaccaIn && 'border-dashed',
              selected
                ? 'border-primary bg-primary'
                : onVideo
                  ? 'border-white/40 web:hover:bg-white/15'
                  : 'native:active:bg-surface-2 border-border-strong web:hover:bg-surface-2'
            )}>
            <Text
              className={cn(
                'font-semibold tabular-nums',
                CHIP_TEXT[size],
                selected
                  ? 'text-primary-foreground'
                  : onVideo
                    ? 'text-white/80'
                    : 'text-foreground-muted'
              )}>
              {partNumber(part, index)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
