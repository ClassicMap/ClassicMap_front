import { MovementChips } from '@/features/player/components/movement-chips';
import { movementName } from '@/features/player/lib/movement-name';
import { MovementScrub } from '@/features/player/components/movement-scrub';
import { GuidePill } from '@/features/player/components/guide-pill';
import { useMovementView } from '@/features/player/hooks/use-movement-view';
import { Text } from '@/components/ui/text';
import { useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { View } from 'react-native';

/**
 * 좁은 화면 영상 아래의 악장 줄: 악장 칩과 지금 악장 이름, 지금 악장 막대, 지금 들을 곳 안내.
 * 이 작품을 원본 파일로 들을 때만 보인다
 * (넓은 화면은 재생바에 같은 것이 있다)
 */
export function MovementStrip({ pieceId, className }: { pieceId: number; className?: string }) {
  const { locale } = useLocale();
  const view = useMovementView();
  if (!view || view.pieceId !== pieceId) return null;
  const part = view.range.part;
  return (
    <View className={cn('gap-2', className)}>
      <View className="flex-row items-center justify-between gap-3">
        <MovementChips view={view} size="md" />
        {part ? (
          <Text numberOfLines={1} className="shrink text-label font-semibold text-primary">
            {movementName(part, locale)}
          </Text>
        ) : null}
      </View>
      <MovementScrub view={view} />
      <GuidePill view={view} detail="artist" reserve />
    </View>
  );
}
