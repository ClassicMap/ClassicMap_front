import { Chip } from '@/components/ui/chip';
import { ScrollView } from '@/components/ui/scroll-view';
import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { Pressable, View } from 'react-native';

export interface DocTab {
  key: string;
  label: string;
}

/** 넓은 화면은 밑줄 칸, 좁은 화면은 44 높이 알약 칸을 가로로 넘긴다(Composer·ComposerPhone 보드) */
export function DocTabs({
  tabs,
  value,
  wide,
  onChange,
  className,
}: {
  tabs: readonly DocTab[];
  value: string | undefined;
  wide: boolean;
  onChange: (key: string) => void;
  className?: string;
}) {
  useLocale();
  if (wide) {
    return (
      // 칸이 많으면 줄을 바꾸지 않고 가로로 넘긴다(밑줄이 바닥 선에 붙어 있어야 해서)
      <View className={cn('mb-5 border-b border-border', className)}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="tablist"
          accessibilityLabel={t('문서 칸')}
          contentContainerClassName="gap-6">
          {tabs.map((tab) => {
            const selected = tab.key === value;
            return (
              <Pressable
                key={tab.key}
                onPress={() => onChange(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                className={cn(
                  'border-b-2 pb-3 web:transition-colors',
                  selected
                    ? 'border-foreground'
                    : 'border-transparent web:hover:border-border-strong'
                )}>
                <Text
                  className={cn(
                    'text-body',
                    selected ? 'font-semibold text-foreground' : 'font-medium text-foreground-muted'
                  )}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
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
      {tabs.map((tab) => (
        <Chip
          key={tab.key}
          label={tab.label}
          selected={tab.key === value}
          onPress={() => onChange(tab.key)}
          accessibilityRole="tab"
          className="h-11 px-4"
        />
      ))}
    </ScrollView>
  );
}
