import { useArtistImage } from '@/features/compare/hooks/use-artist-image';
import { useFileLengthShown } from '@/features/compare/hooks/use-file-length-shown';
import { RepertoireThumb } from '@/features/library/components/repertoire-badge';
import { EntityThumb } from '@/components/shared/entity-thumb';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { clipClock, primaryCredit } from '@/lib/data/comparison';
import { shownLengthMs } from '@/lib/data/shown-length';
import { t, useLocale } from '@/lib/i18n';
import { isPlayablePerformance } from '@/lib/player/compare-track';
import { cn } from '@/lib/utils';
import type { ComparisonPerformance } from '@/types/models';
import { PlusIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable } from 'react-native';

/** 1:1 비교 고르기에서 이 연주의 처지: 지금 듣는 기준 연주 또는 고를 수 있는 후보 */
export type PickState = 'anchor' | 'candidate' | undefined;

/** 얼굴·이름·길이를 담은 연주자 칩. 영화관 모드의 영상 아래 줄과 전체 화면 조작부가 같이 쓴다 */
export function PerformerChip({
  performance,
  image,
  selected,
  onStage = false,
  inRepertoire = false,
  pick,
  onVideo = false,
  onPress,
}: {
  performance: ComparisonPerformance;
  image: string | null;
  selected: boolean;
  /** 아직 틀지 않았지만 무대에 포스터로 서 있는 연주인지 */
  onStage?: boolean;
  inRepertoire?: boolean;
  pick?: PickState;
  /** 영상 위(어두운 바탕)에 놓이는지 */
  onVideo?: boolean;
  onPress: () => void;
}) {
  useLocale();
  const credit = primaryCredit(performance);
  const photo = useArtistImage(credit?.artistId, image);
  const length = shownLengthMs(performance, useFileLengthShown());
  const canPlay = isPlayablePerformance(performance);
  const name = credit?.artistName ?? t('연주자 정보 없음');
  return (
    <Pressable
      onPress={canPlay ? onPress : undefined}
      disabled={!canPlay}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !canPlay }}
      accessibilityLabel={
        !canPlay
          ? t('{name} 준비 중', { name })
          : pick === 'candidate'
            ? t('{name} 연주와 견주기', { name })
            : t('{name} 재생', { name })
      }
      className={cn(
        'h-10 max-w-[280px] shrink-0 flex-row items-center gap-2 rounded-full border pl-[3px] pr-3.5',
        selected
          ? 'border-primary bg-primary'
          : onVideo
            ? 'border-transparent bg-white/15'
            : 'border-transparent bg-surface-2 web:hover:bg-surface-3',
        onStage && !selected && 'border-primary/60',
        pick === 'candidate' && 'border-primary',
        !canPlay && 'opacity-50'
      )}>
      <RepertoireThumb active={inRepertoire} badgeSize={13}>
        <EntityThumb name={credit?.artistName ?? '?'} image={photo} shape="circle" size={32} />
      </RepertoireThumb>
      <Text
        numberOfLines={1}
        className={cn(
          'min-w-0 shrink text-label font-semibold',
          selected ? 'text-primary-foreground' : onVideo ? 'text-white' : 'text-foreground'
        )}>
        {pick === 'anchor' ? t('{name} · 지금 연주', { name }) : name}
      </Text>
      {pick === 'candidate' ? (
        <Icon as={PlusIcon} size={14} className="text-primary" />
      ) : (
        <Text
          className={cn(
            'font-mono text-micro',
            selected
              ? 'text-primary-foreground/80'
              : onVideo
                ? 'text-white/60'
                : 'text-foreground-subtle'
          )}>
          {canPlay ? clipClock(length) : t('준비 중')}
        </Text>
      )}
    </Pressable>
  );
}
