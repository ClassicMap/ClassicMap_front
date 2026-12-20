import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import {
  comparePlayer,
  type SwitchMode,
  useComparePlayer,
} from '@/lib/player/compare-player-store';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { Pressable, View } from 'react-native';

/** 세그먼트에서 고른 칸의 그림자. className으로 켜고 끄지 않는다 (아래 주석) */
export const SELECTED_SHADOW = {
  shadowColor: '#000000',
  shadowOpacity: 0.1,
  shadowRadius: 2,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
} as const;

/** 연주자를 바꿀 때 어디서 이어 들을지 */
export function SwitchModeToggle({ compact = false }: { compact?: boolean }) {
  useLocale();
  const mode = useComparePlayer((state) => state.switchMode);
  const options: { value: SwitchMode; label: string; hint: string }[] = [
    { value: 'resume', label: t('이어서'), hint: t('연주자마다 듣던 곳에서 잇습니다') },
    { value: 'align', label: t('같은 지점'), hint: t('지금 듣던 대목에서 바로 넘어갑니다') },
  ];
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('연주자 전환 방식')}
      className="flex-row items-center gap-2">
      {!compact ? (
        <Text variant="caption" className="text-foreground-subtle">
          {t('전환')}
        </Text>
      ) : null}
      {/* 좁은 화면(compact)은 누르는 곳을 44px 로 둔다 */}
      <View className={cn('flex-row rounded-full bg-surface-2 p-0.5', compact ? 'h-12' : 'h-8')}>
        {options.map((option) => {
          const selected = option.value === mode;
          return (
            <Pressable
              key={option.value}
              onPress={() => comparePlayer.setSwitchMode(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityHint={option.hint}
              // 그림자를 className으로 켜고 끄면 NativeWind가 개발 모드에서 컴포넌트를 바꿔 끼우며 오류를 낸다.
              // 그림자는 style로 준다
              style={selected ? SELECTED_SHADOW : undefined}
              className={cn(
                'justify-center rounded-full',
                compact ? 'h-11 min-w-11 px-4' : 'h-7 px-3',
                selected && 'bg-surface-1'
              )}>
              <Text
                className={cn(
                  compact ? 'text-body-sm' : 'text-label',
                  selected ? 'font-semibold text-foreground' : 'text-foreground-muted'
                )}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
