import type { MovementView } from '@/features/player/hooks/use-movement-view';
import { useSourceBands } from '@/features/player/hooks/use-source-bands';
import { useComparePlayer } from '@/lib/player/compare-player-store';
import { spanIn } from '@/lib/player/movement-view';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { View } from 'react-native';

const percent = (value: number) => `${(value * 100).toFixed(3)}%` as const;

/**
 * 재생 막대 위의 하이라이트 띠. 지금 악장에 든 띠를 모두 그려 오선과 맞춘다:
 * 고른 구간은 금색, 이 악장의 다른 구간은 회색(오선에서 고르지 않은 구간과 같다)
 */
export function HighlightMarks({ view }: { view: MovementView }) {
  const current = useComparePlayer((state) => state.current);
  const { bands } = useSourceBands(current, view);
  return (
    <>
      {bands.map((band) => {
        // 고른 구간은 악장 전체여도 지금처럼 칠하고, 다른 구간은 하이라이트만 칠한다
        const span = band.own || band.highlight ? spanIn(view.range, band) : null;
        if (!span) return null;
        return (
          <View
            key={band.sectorId}
            pointerEvents="none"
            className={cn(
              'absolute -bottom-[3px] -top-[3px] rounded-sm',
              band.own ? 'bg-primary/45' : 'bg-foreground-subtle/50'
            )}
            style={{ left: percent(span.left), width: percent(span.width) }}
          />
        );
      })}
    </>
  );
}
