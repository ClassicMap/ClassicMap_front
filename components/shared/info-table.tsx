import { Text } from '@/components/ui/text';
import { useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { View } from 'react-native';

export interface InfoRow {
  label: string;
  value: string;
}

/**
 * 상세 화면 「기본 정보」 표(이름·출생·국적 …). 값이 빈 줄은 그리지 않는다.
 * 넓은 화면은 오른쪽 칸에 촘촘히, 좁은 화면은 줄마다 선을 긋는다(캔버스 Artist·ArtistPhone 보드)
 */
export function InfoTable({
  title,
  rows,
  wide,
}: {
  title: string;
  rows: readonly (InfoRow | null)[];
  wide: boolean;
}) {
  useLocale();
  const shown = rows.filter((row): row is InfoRow => Boolean(row && row.value.trim()));
  if (shown.length === 0) return null;
  return (
    <View>
      <Text variant={wide ? 'headline' : 'title3'} className={wide ? 'mb-3.5' : 'mb-3'}>
        {title}
      </Text>
      <View className={wide ? 'gap-2.5' : undefined}>
        {shown.map((row, index) => (
          <View
            key={row.label}
            className={cn(
              'flex-row items-baseline',
              wide ? 'gap-3' : 'gap-4 py-2.5',
              !wide && index > 0 && 'border-t border-border'
            )}>
            <Text
              className={cn(
                'shrink-0 text-foreground-muted',
                wide ? 'w-[76px] text-caption' : 'w-[84px] text-body-sm text-foreground-subtle'
              )}>
              {row.label}
            </Text>
            <Text className="min-w-0 flex-1 text-body-sm text-foreground">{row.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
