import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useFileLengthShown } from '@/features/compare/hooks/use-file-length-shown';
import { fileMediaOf } from '@/lib/data/shown-length';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ComparisonPerformance } from '@/types/models';
import { PlayIcon } from 'lucide-react-native';
import { Pressable } from 'react-native';

/**
 * 「전곡 듣기」: 이 연주를 작품 처음(1악장 시작)부터 작품 끝까지 원본 파일로 튼다.
 * 전곡 모드이고 파일 하나가 작품 전체를 덮을 때만 보인다(재생 스토어가 원본 파일로 트는 조건과 같다)
 */
export function FullPieceButton({
  performance,
  onPlay,
  className,
}: {
  /** 틀 연주: 지금 고른 연주, 없으면 지금 구간의 첫 재생 가능 연주 */
  performance: ComparisonPerformance | undefined;
  /** 원본 좌표 초부터 튼다 */
  onPlay: (performance: ComparisonPerformance, fromSourceSec: number) => void;
  className?: string;
}) {
  useLocale();
  const fileShown = useFileLengthShown();
  const media = performance ? fileMediaOf(performance, fileShown) : null;
  if (!performance || !media) return null;
  return (
    <Pressable
      onPress={() => onPlay(performance, media.work.startMs / 1000)}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityHint={t('작품 처음부터 끝까지 이어 들어요')}
      className={cn(
        'native:active:bg-surface-2 h-9 flex-row items-center gap-1.5 rounded-full border border-border-strong px-3.5 web:transition-colors web:duration-fast web:hover:bg-surface-2',
        className
      )}>
      <Icon as={PlayIcon} size={14} className="fill-foreground text-foreground" />
      <Text className="text-label font-semibold text-foreground">{t('전곡 듣기')}</Text>
    </Pressable>
  );
}
