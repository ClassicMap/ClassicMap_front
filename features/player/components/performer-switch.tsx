import { EntityThumb } from '@/components/shared/entity-thumb';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { Equalizer } from '@/features/player/components/equalizer';
import { clipClock } from '@/lib/data/comparison';
import { relocalize, t, useLocale } from '@/lib/i18n';
import { comparePlayer, useComparePlayer } from '@/lib/player/compare-player-store';
import { cn } from '@/lib/utils';
import { ArrowLeftRightIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

/** 같은 곡을 연주한 사람이 둘 이상이라 연주자를 바꿀 수 있는가 */
export function useCanSwitchPerformer(): boolean {
  return useComparePlayer((state) => state.queue.length >= 2);
}

const SIZES = {
  /** 넓은 창 재생 바의 지금 곡 칩에서 여는 목록 */
  compact: {
    title: 'text-caption font-semibold text-foreground-muted',
    head: 'pb-2 pl-2.5 pr-1.5 pt-1.5',
    spot: 'h-[26px] px-2.5',
    spotText: 'text-caption font-semibold',
    spotIcon: 13,
    list: 'gap-0.5',
    row: 'min-h-12 gap-3 rounded-md px-2.5 py-[7px]',
    face: 30,
    name: 'text-[13.5px] leading-[18px] font-semibold',
    time: 'text-[11.5px] font-semibold',
    eq: 10,
  },
  /** 좁은 화면의 화면 전체 재생 창 */
  large: {
    title: 'text-[17px] leading-6 font-bold text-foreground',
    head: 'pb-2',
    spot: 'h-11 px-4',
    spotText: 'text-body-sm font-semibold',
    spotIcon: 14,
    list: '-mx-3 gap-0.5',
    row: 'min-h-[60px] gap-3.5 rounded-xl px-3',
    face: 36,
    name: 'text-headline',
    time: 'text-body-sm',
    eq: 12,
  },
} as const;

/**
 * 「연주자 변경」 목록. 같은 곡의 다른 연주로 바로 바꾸고, 머리의 「같은 지점」으로 바꾸는 방식을 고른다.
 * 지금 연주자 줄은 금색 테와 재생 위치를 단다. 연주자 바꾸기·같은 지점은 재생 바의 다른 단추와 같은 스토어 동작이다
 */
export function PerformerSwitch({
  size,
  className,
}: {
  size: keyof typeof SIZES;
  className?: string;
}) {
  const { locale } = useLocale();
  const queue = useComparePlayer((state) => state.queue);
  const currentId = useComparePlayer((state) => state.current?.performanceId ?? null);
  const playing = useComparePlayer((state) => state.playing);
  const position = useComparePlayer((state) => state.progress.current);
  const align = useComparePlayer((state) => state.switchMode === 'align');
  const tracks = React.useMemo(() => queue.map((track) => relocalize(track)), [queue, locale]);
  const s = SIZES[size];
  const large = size === 'large';

  return (
    <View className={className}>
      <View className={cn('flex-row items-center justify-between gap-3', s.head)}>
        <Text accessibilityRole="header" className={s.title}>
          {t('연주자 변경')}
        </Text>
        <Pressable
          onPress={() => comparePlayer.setSwitchMode(align ? 'resume' : 'align')}
          accessibilityRole="switch"
          aria-checked={align}
          accessibilityLabel={t('같은 지점에서 연주자 바꾸기')}
          className={cn(
            'cm-tint flex-row items-center gap-1.5 rounded-full border',
            s.spot,
            align
              ? large
                ? 'border-primary'
                : 'border-transparent bg-primary/15'
              : 'native:active:bg-surface-3 border-border-strong web:hover:bg-surface-3'
          )}>
          <Icon
            as={ArrowLeftRightIcon}
            size={s.spotIcon}
            className={align ? 'text-primary' : 'text-foreground-muted'}
          />
          <Text className={cn(s.spotText, align ? 'text-primary' : 'text-foreground-muted')}>
            {t('같은 지점')}
          </Text>
        </Pressable>
      </View>
      <View className={s.list}>
        {tracks.map((track) => {
          const selected = track.performanceId === currentId;
          return (
            <Pressable
              key={track.performanceId}
              onPress={() => {
                if (!selected) comparePlayer.choosePerformer(track.performanceId);
              }}
              accessibilityRole="button"
              aria-current={selected ? 'true' : undefined}
              accessibilityLabel={
                selected
                  ? t('지금 연주자 {name}', { name: track.artistName })
                  : t('{name} 연주로 바꾸기', { name: track.artistName })
              }
              className={cn(
                'flex-row items-center',
                s.row,
                selected
                  ? large
                    ? 'bg-surface-2'
                    : 'bg-surface-3'
                  : 'native:active:bg-surface-2 web:hover:bg-surface-3'
              )}>
              <View
                className={cn(
                  'rounded-full border-2',
                  selected ? 'border-primary' : 'border-transparent'
                )}>
                <EntityThumb
                  name={track.artistName}
                  image={track.artistImageUrl}
                  shape="circle"
                  size={s.face}
                />
              </View>
              <Text
                numberOfLines={1}
                className={cn(
                  'min-w-0 flex-1',
                  s.name,
                  selected ? 'text-primary' : 'text-foreground',
                  large && !selected && 'font-medium'
                )}>
                {track.artistName}
              </Text>
              {selected ? (
                <View className="flex-row items-center gap-1.5">
                  <Equalizer playing={playing} size={s.eq} />
                  <Text className={cn('tabular-nums text-primary', s.time)}>
                    {clipClock(position * 1000)}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
