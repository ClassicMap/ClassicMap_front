import { Text } from '@/components/ui/text';
import type { DiffRow } from '@/features/wiki/lib/diff';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { View } from 'react-native';

/**
 * 두 판의 문단 비교(History 보드). 같음은 흐리게, 지움은 붉은 바탕에 취소선, 넣음은 푸른 바탕.
 * 고친 문단은 앞 판 줄과 뒤 판 줄을 나란히 두고 바뀐 낱말만 짚는다.
 * 색만으로 가르지 않게 줄 앞에 −/+ 를 단다.
 */
export function DiffRows({ rows }: { rows: readonly DiffRow[] }) {
  useLocale();
  if (rows.length === 0) {
    return (
      <Text variant="bodySm" className="text-foreground-muted">
        {t('바뀐 글이 없습니다.')}
      </Text>
    );
  }
  return (
    <View className="gap-2">
      {rows.map((row, index) => {
        if (row.kind === 'same') {
          return (
            <View key={index} className="rounded-lg bg-surface-2 px-4 py-3">
              <Text variant="bodySm" className="text-foreground-muted" numberOfLines={3}>
                {row.text}
                <Text variant="micro">{`  ${t('(같음)')}`}</Text>
              </Text>
            </View>
          );
        }
        if (row.kind === 'removed' || row.kind === 'added') {
          return <Line key={index} kind={row.kind} text={row.text} />;
        }
        return (
          <View key={index} className="overflow-hidden rounded-lg">
            <Line
              kind="removed"
              grouped
              parts={row.parts.filter((part) => part.kind !== 'added')}
            />
            <Line
              kind="added"
              grouped
              parts={row.parts.filter((part) => part.kind !== 'removed')}
            />
          </View>
        );
      })}
    </View>
  );
}

function Line({
  kind,
  text,
  parts,
  grouped,
}: {
  kind: 'removed' | 'added';
  text?: string;
  parts?: { text: string; kind: 'same' | 'removed' | 'added' }[];
  grouped?: boolean;
}) {
  useLocale();
  const removed = kind === 'removed';
  return (
    <View
      accessibilityLabel={removed ? t('지운 글') : t('넣은 글')}
      className={cn(
        'flex-row gap-3 px-4 py-3',
        !grouped && 'rounded-lg',
        removed ? 'bg-destructive/15' : 'bg-info/15'
      )}>
      <Text className="text-body-sm font-semibold text-foreground">{removed ? '−' : '+'}</Text>
      <Text className="flex-1 text-body-sm text-foreground">
        {parts
          ? parts.map((part, index) =>
              part.kind === 'same' ? (
                <Text key={index} className="text-body-sm text-foreground/80">
                  {part.text}
                </Text>
              ) : (
                <Text
                  key={index}
                  className={cn(
                    'text-body-sm font-semibold text-foreground',
                    removed ? 'line-through' : 'underline'
                  )}>
                  {part.text}
                </Text>
              )
            )
          : text}
      </Text>
    </View>
  );
}
