import { Icon } from '@/components/ui/icon';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { LayoutGridIcon, type LucideIcon, MaximizeIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

/** 본문이 아주 낮아도 무대가 이보다 작아지지 않는다 */
const STAGE_MIN_HEIGHT = 240;
/** 아래 줄의 높이를 재기 전에 쓰는 값(칩 한 줄) */
const STRIP_HEIGHT = 64;

/**
 * 영화관 모드의 무대. 유튜브처럼 본문 맨 위에 폭 가득 두고, 바로 아래 줄(`strip`: 연주자 고르기)까지 한 화면에
 * 들어오게 높이를 맞춘다. 영상은 검은 바탕 안에 통째로 그려 위아래가 잘리지 않는다.
 * 높이만 잰 값으로 묶고 폭은 브라우저에 맡겨, 대기열이 열리며 본문이 좁아지는 동안에도 어긋나지 않는다
 */
export function TheaterStage({
  viewHeight,
  strip,
  stale = false,
  onExit,
  onToggleFullscreen,
  children,
}: {
  /** 본문(스크롤 영역)의 높이. 재기 전이면 0 */
  viewHeight: number;
  strip: React.ReactNode;
  /** 새 구간 연주를 받는 동안 이전 구간 연주를 흐리게 남긴다 */
  stale?: boolean;
  onExit: () => void;
  onToggleFullscreen: () => void;
  /** 영상 자리나 포스터 */
  children: React.ReactNode;
}) {
  useLocale();
  const [stripHeight, setStripHeight] = React.useState(STRIP_HEIGHT);
  const maxHeight = viewHeight > 0 ? Math.max(STAGE_MIN_HEIGHT, viewHeight - stripHeight) : '70vh';
  return (
    <View className={cn('cm-settle -mx-7 mb-4', stale && 'cm-stale')}>
      <View
        className="relative aspect-video w-full overflow-hidden bg-black"
        style={{ maxHeight } as object}>
        {children}
        <TooltipProvider delay={300}>
          <View className="absolute right-3 top-3 z-raised flex-row gap-2">
            <StageButton icon={LayoutGridIcon} label={t('모아 보기 (T)')} onPress={onExit} />
            <StageButton
              icon={MaximizeIcon}
              label={t('전체 화면 (F)')}
              onPress={onToggleFullscreen}
            />
          </View>
        </TooltipProvider>
      </View>
      <View
        className="px-7 py-3"
        onLayout={(event) => setStripHeight(event.nativeEvent.layout.height)}>
        {strip}
      </View>
    </View>
  );
}

/** 영상 오른쪽 위의 둥근 단추 */
function StageButton({
  icon,
  label,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            className="size-9 items-center justify-center rounded-full bg-black/55 web:hover:bg-black/80">
            <Icon as={icon} size={16} className="text-white" />
          </Pressable>
        }
      />
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
