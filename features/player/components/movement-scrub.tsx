import { ContinueButton, useContinueOffered } from '@/features/player/components/continue-button';
import { LoadingMark } from '@/features/player/components/loading-mark';
import { ScrubBar } from '@/features/player/components/scrub-bar';
import { useLoadingShown } from '@/features/player/hooks/use-loading-shown';
import { useGuideMoments } from '@/features/player/hooks/use-listening-guide';
import { type MovementView, seekInMovement } from '@/features/player/hooks/use-movement-view';
import { Text } from '@/components/ui/text';
import { clipClock } from '@/lib/data/comparison';
import { t } from '@/lib/i18n';
import { fractionIn, spanIn } from '@/lib/player/movement-view';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { View } from 'react-native';

const percent = (value: number) => `${(value * 100).toFixed(3)}%` as const;

/**
 * 원본 파일로 들을 때의 재생 막대: 지금 악장 하나를 처음부터 끝까지 그린다. 시간도 악장 처음부터 잰다.
 * 하이라이트 띠는 그 띠가 든 악장에만 옅은 금색으로 칠하고, 다음 악장이 쉼 없이 들어오면(또는 경계가 대략이면)
 * 끝을 점선으로 둔다. 노트의 들을 곳은 금색 눈금으로 찍는다. 누르거나 끌면 원본 좌표로 옮긴다
 */
export function MovementScrub({
  view,
  leading,
  className,
}: {
  view: MovementView;
  /** 시간 앞에 둘 것(넓은 바의 악장 칩) */
  leading?: React.ReactNode;
  className?: string;
}) {
  const [scrub, setScrub] = React.useState<number | null>(null);
  // 띠 창 끝이 다가오면 길이 자리에 「계속 듣기」를 띄운다(누르면 창이 늘어 길이가 바뀐다)
  const offered = useContinueOffered();
  // 싣거나 옮긴 자리를 1초 넘게 기다리면 지금 시간 자리에 도는 표시
  const loading = useLoadingShown();
  const { range } = view;
  const length = Math.max(0, range.toSec - range.fromSec);
  const fraction = fractionIn(range, view.sourceSec);
  const shown = (scrub ?? fraction) * length;
  const band = spanIn(range, view.band);
  // 노트의 들을 곳: 이 악장 안의 것만 금색 눈금으로
  const moments = useGuideMoments();
  const ticks = moments
    .map((moment) => moment.atMs / 1000)
    .filter((sec) => sec >= range.fromSec && sec <= range.toSec);
  return (
    <View className={cn('w-full flex-row items-center gap-2.5', className)}>
      {leading}
      {loading ? (
        <LoadingMark className="w-10 items-end" />
      ) : (
        <Text variant="mono" className="w-10 text-right text-foreground-muted">
          {clipClock(shown * 1000)}
        </Text>
      )}
      <ScrubBar
        value={fraction}
        onScrub={setScrub}
        onCommit={(value) => {
          setScrub(null);
          seekInMovement(range, value);
        }}
        label={t('재생 위치')}
        valueText={(value) => `${clipClock(value * length * 1000)} / ${clipClock(length * 1000)}`}
        step={length > 0 ? 5 / length : 0.05}
        disabled={length <= 0}
        tooltip
        marks={
          <>
            {band ? (
              <View
                pointerEvents="none"
                className="absolute -bottom-[3px] -top-[3px] rounded-sm bg-primary/45"
                style={{ left: percent(band.left), width: percent(band.width) }}
              />
            ) : null}
            {ticks.map((sec) => (
              <View
                key={sec}
                pointerEvents="none"
                className="absolute -bottom-[5px] -top-[5px] -ml-px w-0.5 rounded-full bg-primary"
                style={{ left: percent(fractionIn(range, sec)) }}
              />
            ))}
            {range.roughEnd ? <RoughEnd /> : null}
          </>
        }
      />
      {offered ? (
        <ContinueButton />
      ) : (
        <Text variant="mono" className="w-10 text-foreground-muted">
          {clipClock(length * 1000)}
        </Text>
      )}
    </View>
  );
}

/** 끝 경계가 대략(아타카·낮은 확신): 세로 점선. 앱의 한쪽 점선 테두리가 고르지 않아 점 셋으로 그린다 */
function RoughEnd() {
  return (
    <View
      pointerEvents="none"
      className="absolute -bottom-[5px] -right-px -top-[5px] w-0.5 justify-between">
      {[0, 1, 2].map((index) => (
        <View key={index} className="h-[3px] w-0.5 rounded-full bg-foreground-muted" />
      ))}
    </View>
  );
}
