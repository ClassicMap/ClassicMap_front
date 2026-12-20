import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { View } from 'react-native';

/**
 * 연주 설명 칸. 아직 사람이 쓴 연주 설명이 없어 빈 상태 문구만 둔다(AI 노트는 화면에서 내렸다).
 * 오른쪽 끝에 「앨범 보기」 같은 단추를 붙인다
 */
export function PerformanceDescription({
  trailing,
  className,
}: {
  trailing?: React.ReactNode;
  className?: string;
}) {
  useLocale();
  return (
    <View
      className={cn(
        'min-h-12 flex-row items-center gap-3 rounded-[10px] bg-surface-1 px-3 py-1.5',
        className
      )}>
      <Text variant="caption" className="min-w-0 flex-1 text-[13.5px] text-foreground-subtle">
        {t('아직 이 연주 설명이 없습니다.')}
      </Text>
      {trailing}
    </View>
  );
}
