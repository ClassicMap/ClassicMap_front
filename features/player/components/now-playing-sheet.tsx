import { PlayGlyph } from '@/components/shared/icons';
import { Icon } from '@/components/ui/icon';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { PerformanceFavoriteButton } from '@/features/library/components/favorite-button';
import { PieceArt } from '@/features/piece/components/piece-art';
import { LoadingMark } from '@/features/player/components/loading-mark';
import {
  PerformerSwitch,
  useCanSwitchPerformer,
} from '@/features/player/components/performer-switch';
import { QueuePanel, RepeatButton, ShuffleButton } from '@/features/player/components/queue-panel';
import { ScrubBar } from '@/features/player/components/scrub-bar';
import { useSongNav } from '@/features/player/components/song-nav';
import { useLoadingShown } from '@/features/player/hooks/use-loading-shown';
import { HighlightMarks } from '@/features/player/components/highlight-marks';
import { seekInMovement, useMovementView } from '@/features/player/hooks/use-movement-view';
import { clipClock, youtubeWatchUrl } from '@/lib/data/comparison';
import { t, useLocale } from '@/lib/i18n';
import { shell, useShell } from '@/lib/layout/shell-state';
import {
  comparePlayer,
  type ComparePlayerTrack,
  useComparePlayer,
} from '@/lib/player/compare-player-store';
import { fractionIn } from '@/lib/player/movement-view';
import { useComposer } from '@/lib/query/hooks/use-composers';
import { cn } from '@/lib/utils';
import {
  ChevronDownIcon,
  ExternalLinkIcon,
  ListMusicIcon,
  PauseIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { Linking, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView } from '@/components/ui/scroll-view';

/** 표지 한 변(px). 좁은 화면이면 좌우 여백 20 을 남기고 줄인다 */
const COVER = 300;

/**
 * 좁은 화면(앱·좁은 웹)의 화면 전체 재생 창. 미니 플레이어를 누르면 아래에서 올라온다.
 * 표지·제목·위치 막대·재생 조작·「연주자 변경」을 한 화면에 둔다. 표지를 누르면 그 비교 화면으로 간다.
 * 대기열 시트는 이 창 안에서 연다(앱에서 창 위에 시트를 겹쳐 띄우려면 창 안쪽에 있어야 한다)
 */
export function NowPlayingSheet({
  open,
  onOpenChange,
  track,
  sectorName,
  onGoToCompare,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  track: ComparePlayerTrack;
  sectorName: string;
  onGoToCompare: () => void;
}) {
  useLocale();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const cover = Math.min(COVER, width - 40);
  const composer = useComposer(open ? track.composerId : undefined);
  const switchable = useCanSwitchPerformer();
  const queueOpen = useShell((state) => state.queueSheetOpen);
  const watchUrl = youtubeWatchUrl(track) ?? null;
  const subtitle = [composer.data?.name, track.artistName, sectorName].filter(Boolean).join(' · ');
  const leave = (action: () => void) => {
    onOpenChange(false);
    action();
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        aria-label={t('지금 재생')}
        closeLabel={t('재생 화면 닫기')}
        className="rounded-t-[20px] border-t border-border bg-background"
        // 위 상태 막대 아래(웹은 8px)까지만 덮어 둥근 위 모서리가 보이게 한다
        style={{ height: height - Math.max(insets.top, 8) }}>
        <ScrollView
          className="flex-1"
          contentContainerClassName="px-5 pt-2"
          contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
          <View className="mx-auto mb-1 h-[5px] w-10 rounded-full bg-foreground-faint" />
          <View className="flex-row items-center justify-between">
            <Pressable
              onPress={() => onOpenChange(false)}
              accessibilityRole="button"
              accessibilityLabel={t('접기')}
              className="native:active:bg-surface-2 -ml-2 size-11 items-center justify-center rounded-full web:hover:bg-surface-2">
              <Icon as={ChevronDownIcon} size={24} className="text-foreground" />
            </Pressable>
            <Text className="text-label font-semibold text-foreground-muted">{t('지금 재생')}</Text>
            <Pressable
              onPress={() => shell.setQueueSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t('재생 대기열')}
              className="native:active:bg-surface-2 -mr-2 size-11 items-center justify-center rounded-full web:hover:bg-surface-2">
              <Icon as={ListMusicIcon} size={22} className="text-foreground" />
            </Pressable>
          </View>

          <Pressable
            onPress={() => leave(onGoToCompare)}
            accessibilityRole="link"
            accessibilityLabel={t('{title} 비교 화면으로', { title: track.pieceTitle })}
            className="mt-3 self-center">
            <PieceArt
              coverVideoId={track.videoId}
              fallbackImage={track.artistImageUrl}
              fallbackName={track.artistName}
              size={cover}
              radius={12}
            />
          </Pressable>

          <View className="mt-6 flex-row items-center gap-3">
            <View className="min-w-0 flex-1">
              <Text
                numberOfLines={2}
                className="text-[23px] font-bold leading-[29px] tracking-tight text-foreground">
                {track.pieceTitle}
              </Text>
              <Text numberOfLines={1} className="mt-1 text-body text-foreground-muted">
                {subtitle}
              </Text>
            </View>
            {track.sourceId !== undefined ? (
              <PerformanceFavoriteButton
                target={{ pieceId: track.pieceId, sourceId: track.sourceId }}
                name={track.artistName}
                className="-mr-2 size-11"
              />
            ) : null}
          </View>

          <SheetSeek track={track} />
          <SheetControls onDetached={() => leave(onGoToCompare)} />

          {switchable ? (
            <>
              <View className="mb-3.5 mt-7 h-px bg-border" />
              <PerformerSwitch size="large" />
              <Text className="mt-3 text-[13.5px] leading-5 text-foreground-muted">
                {t('같은 지점을 켜면 바꾼 연주도 지금 대목에서 이어집니다.')}
              </Text>
            </>
          ) : null}

          <View className="mt-6 flex-row flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
            {watchUrl ? (
              <Pressable
                onPress={() => void Linking.openURL(watchUrl)}
                accessibilityRole="link"
                className="native:active:bg-surface-2 -ml-2 h-11 flex-row items-center gap-2 rounded-full px-2 web:hover:bg-surface-2">
                <Icon as={ExternalLinkIcon} size={16} className="text-foreground-muted" />
                <Text className="text-body-sm text-foreground-muted">{t('YouTube 원본')}</Text>
              </Pressable>
            ) : (
              <View />
            )}
            <Pressable
              onPress={() => leave(() => comparePlayer.close())}
              accessibilityRole="button"
              className="native:active:bg-surface-2 -mr-2 h-11 justify-center rounded-full px-2 web:hover:bg-surface-2">
              <Text className="text-body-sm text-foreground-muted">{t('플레이어 닫기')}</Text>
            </Pressable>
          </View>
        </ScrollView>

        <Sheet open={queueOpen} onOpenChange={shell.setQueueSheetOpen}>
          <SheetContent
            side="bottom"
            aria-label={t('재생 대기열')}
            closeLabel={t('대기열 닫기')}
            style={{ height: '82%', paddingBottom: insets.bottom }}>
            <QueuePanel onClose={() => shell.setQueueSheetOpen(false)} />
          </SheetContent>
        </Sheet>
      </SheetContent>
    </Sheet>
  );
}

/** 위치 막대와 시각. 원본 파일로 들으면 지금 악장 하나를 처음부터 끝까지 그린다(재생 바와 같다) */
function SheetSeek({ track }: { track: ComparePlayerTrack }) {
  useLocale();
  const progress = useComparePlayer((state) => state.progress);
  const movement = useMovementView();
  const loading = useLoadingShown();
  const [scrub, setScrub] = React.useState<number | null>(null);
  const range = movement?.range ?? null;
  const length = range
    ? Math.max(0, range.toSec - range.fromSec)
    : progress.duration || track.durationSec;
  const value =
    range && movement
      ? fractionIn(range, movement.sourceSec)
      : length > 0
        ? progress.current / length
        : 0;
  const shown = (scrub ?? value) * length;
  return (
    <View className="mt-3.5">
      <ScrubBar
        size="large"
        value={value}
        onScrub={setScrub}
        onCommit={(next) => {
          setScrub(null);
          if (range) seekInMovement(range, next);
          else comparePlayer.seek(next * length);
        }}
        label={t('재생 위치')}
        valueText={(next) => `${clipClock(next * length * 1000)} / ${clipClock(length * 1000)}`}
        step={length > 0 ? 5 / length : 0.05}
        disabled={length <= 0}
        marks={movement ? <HighlightMarks view={movement} /> : undefined}
      />
      <View className="-mt-1 flex-row items-center justify-between">
        {loading ? (
          <LoadingMark />
        ) : (
          <Text className="text-label tabular-nums text-foreground-muted">
            {clipClock(shown * 1000)}
          </Text>
        )}
        <Text className="text-label tabular-nums text-foreground-muted">
          {clipClock(length * 1000)}
        </Text>
      </View>
    </View>
  );
}

/** 섞기 48 · 이전 56 · 재생 원 64 · 다음 56 · 반복 48 (Spotify iOS 실측 비율) */
/** `onDetached`: 영상이 붙어 있지 않아 재생을 못 할 때(앱에서 비교 화면을 떠났거나 되살린 곡) 비교 화면으로 */
function SheetControls({ onDetached }: { onDetached: () => void }) {
  useLocale();
  const playing = useComparePlayer((state) => state.playing);
  const restored = useComparePlayer((state) => state.restored);
  const nav = useSongNav();
  return (
    <View className="mt-3.5 flex-row items-center justify-between">
      <ShuffleButton size="sheet" />
      {/* 3초 넘게 들었으면 처음으로, 그 안이면 들은 순서의 이전 곡으로 */}
      <Pressable
        onPress={() => comparePlayer.previous()}
        accessibilityRole="button"
        accessibilityLabel={nav.prevLabel}
        className="cm-press size-14 items-center justify-center rounded-full">
        <Icon as={SkipBackIcon} size={34} className="fill-foreground text-foreground" />
      </Pressable>
      <Pressable
        onPress={() => {
          if (!comparePlayer.togglePlay()) onDetached();
        }}
        accessibilityRole="button"
        accessibilityLabel={playing ? t('일시정지') : restored ? t('이어 듣기') : t('재생')}
        className="cm-press-solid size-16 items-center justify-center rounded-full bg-foreground">
        {playing ? (
          <Icon as={PauseIcon} size={26} className="fill-background text-background" />
        ) : (
          <PlayGlyph size={24} className="text-background" />
        )}
      </Pressable>
      <Pressable
        onPress={() => comparePlayer.next()}
        disabled={!nav.hasNext}
        accessibilityRole="button"
        accessibilityLabel={nav.nextLabel}
        className={cn(
          'cm-press size-14 items-center justify-center rounded-full',
          !nav.hasNext && 'opacity-40'
        )}>
        <Icon as={SkipForwardIcon} size={34} className="fill-foreground text-foreground" />
      </Pressable>
      <RepeatButton size="sheet" />
    </View>
  );
}
