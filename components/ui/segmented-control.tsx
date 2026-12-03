import { useLocale } from '@/lib/i18n';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';

/**
 * 고른 칸의 그림자. 그림자를 className 으로 켜고 끄면 NativeWind 가 개발 모드에서 컴포넌트를 바꿔 끼우며
 * 오류를 내므로 style 로 준다(features/compare/components/switch-mode-toggle 과 같은 값)
 */
const SELECTED_SHADOW = {
  shadowColor: '#000000',
  shadowOpacity: 0.1,
  shadowRadius: 2,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
} as const;

export interface SegmentedControlOption<T extends string> {
  value: T;
  label: string;
}

/**
 * 같은 내용을 다른 방식으로 보는 두세 칸 전환(영화 화면 「찾는 방법」과 같은 모양).
 * 거르기는 칩(`Chip`)을 쓰고, 보기 방식을 바꿀 때만 쓴다.
 */
function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  className,
}: {
  options: readonly SegmentedControlOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  className?: string;
}) {
  useLocale();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      className={cn('h-9 flex-row self-start rounded-full bg-surface-2 p-0.5', className)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            style={selected ? SELECTED_SHADOW : undefined}
            className={cn(
              'h-8 items-center justify-center rounded-full px-4',
              Platform.select({
                web: 'outline-none transition-colors duration-fast ease-standard focus-visible:ring-2 focus-visible:ring-ring/60',
              }),
              selected ? 'bg-surface-1' : 'web:hover:bg-surface-3'
            )}>
            <Text
              numberOfLines={1}
              className={cn(
                'text-label',
                selected ? 'font-semibold text-foreground' : 'text-foreground-muted'
              )}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export { SegmentedControl };
