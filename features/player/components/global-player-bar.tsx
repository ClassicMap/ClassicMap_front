import { PieceArt } from '@/features/piece/components/piece-art';
import {
  compareHrefFor,
  useDesktopPlayerBarVisible,
} from '@/features/player/components/player-bar-helpers';
import { setPlayerBarOutlet } from '@/features/player/lib/player-bar-outlet';
import { QueueButton, RepeatButton, ShuffleButton } from '@/features/player/components/queue-panel';
import { useSongNav } from '@/features/player/components/song-nav';
import {
  PerformerSwitch,
  useCanSwitchPerformer,
} from '@/features/player/components/performer-switch';
import { PlayGlyph } from '@/components/shared/icons';
import { VolumeControl } from '@/features/player/components/volume-control';
import { ScrubBar } from '@/features/player/components/scrub-bar';
import { HighlightPill } from '@/features/player/components/highlight-pill';
import { MovementScrub } from '@/features/player/components/movement-scrub';
import { MovementChips } from '@/features/player/components/movement-chips';
import { useMovementView, useShownSectorName } from '@/features/player/hooks/use-movement-view';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Equalizer } from '@/features/player/components/equalizer';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { clipClock, youtubeWatchUrl } from '@/lib/data/comparison';
import { relocalize, t, useLocale } from '@/lib/i18n';
import {
  comparePlayer,
  type ComparePlayerTrack,
  useComparePlayer,
} from '@/lib/player/compare-player-store';
import { SHELL } from '@/lib/layout/shell-layout';
import { cn } from '@/lib/utils';
import { type Href, useRouter } from 'expo-router';
import {
  ChevronsUpDownIcon,
  ExternalLinkIcon,
  MaximizeIcon,
  MoreHorizontalIcon,
  PauseIcon,
  SkipBackIcon,
  SkipForwardIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';

/**
 * 바 배치. 가운데 재생 조작이 늘 바 한가운데 오도록 왼쪽(지금 곡)과 오른쪽(소리·대기열·전체 화면·더 보기)을 같은 폭으로 나눈다.
 * 양쪽 칸에 들어가는 만큼만 보이고, 좁아질수록 소리 막대 → 셔플·반복 → 표지 순서로 접는다.
 * 연주자는 왼쪽 지금 곡 칩을 눌러 여는 「연주자 변경」 목록에서 바꾼다.
 * 왼쪽 그림은 어느 화면에서나 음반 표지다(`cover` 가 그 한 변). 영상은 비교 화면 본문에서만 보인다
 */
interface BarLayout {
  center: number;
  cover: number | null;
  modes: boolean;
  volume: number;
  /** 양쪽 칸에 이만큼은 있어야 한다 (px) */
  needs: number;
}

const LAYOUTS: readonly BarLayout[] = [
  { center: 380, cover: 54, modes: true, volume: 76, needs: 250 },
  { center: 360, cover: 54, modes: true, volume: 0, needs: 210 },
  { center: 300, cover: 45, modes: false, volume: 0, needs: 170 },
  { center: 240, cover: null, modes: false, volume: 0, needs: 0 },
];

/** 바 안쪽 여백(좌우 16)과 칸 사이 간격(16 두 번) */
const BAR_CHROME = 64;

function layoutFor(width: number): BarLayout {
  if (width === 0) return LAYOUTS[0];
  return (
    LAYOUTS.find((layout) => (width - BAR_CHROME - layout.center) / 2 >= layout.needs) ??
    LAYOUTS[LAYOUTS.length - 1]
  );
}

/**
 * 데스크톱 셸 하단 플레이바. 듣는 곡이 있으면 어느 화면에서나 같은 자리·같은 모양으로 뜬다(비교 화면도 이 바를 쓴다).
 * 제목을 누르면 그 비교 화면으로 가 같은 자리에서 이어진다.
 * ⏮ ⏭는 재생 목록을 따라 곡을 넘기고, 연주자는 오른쪽 ‹ 연주자 n/m ›로 바꾼다.
 * 1:1 비교 중에는 그 화면의 조작부(재생·A⇄B·구간 반복 진행바)가 이 바 안에 들어온다.
 */
export function GlobalPlayerBar() {
  const { locale } = useLocale();
  const router = useRouter();
  const stored = useComparePlayer((state) => state.current);
  // 저장해 둔 곡 이름을 지금 언어로(언어를 바꿔도 재생 중인 곡이 그대로 보이게)
  const current = React.useMemo(() => (stored ? relocalize(stored) : stored), [stored, locale]);
  const playing = useComparePlayer((state) => state.playing);
  const restored = useComparePlayer((state) => state.restored);
  const nav = useSongNav();
  const progress = useComparePlayer((state) => state.progress);
  const [scrub, setScrub] = React.useState<number | null>(null);
  // 바가 좁으면 차례로 접는다
  const [barWidth, setBarWidth] = React.useState(0);
  const layout = layoutFor(barWidth);
  const visible = useDesktopPlayerBarVisible();
  const focus = useComparePlayer((state) => state.focus !== null);
  // 하이라이트 알약은 비교 화면에서 볼 때만 바 위에 띄운다. 영화관 모드·전체 화면이면 영상 위에 뜬다
  const pillHere = useComparePlayer(
    (state) => state.surface === 'slot' && !state.theater && !state.fullscreen
  );
  // 원본 파일로 들으면 막대가 지금 악장을 그린다(클립이면 null 이라 지금 막대 그대로)
  const movement = useMovementView();
  // 다른 악장으로 넘어가 들으면 부제도 지금 악장
  const sectorName = useShownSectorName(current);

  // 1:1 비교 중에는 그 화면이 두 영상을 직접 튼다. 바는 같은 자리·같은 모양으로 남기고 안쪽만 그 화면에 빌려준다
  if (focus) {
    return (
      <View
        ref={setPlayerBarOutlet}
        className="h-full bg-surface-1"
        style={{ borderRadius: SHELL.radius }}
      />
    );
  }
  if (!current || !visible) return null;
  const duration = progress.duration || current.durationSec;
  const shownSeconds = scrub !== null ? scrub * duration : progress.current;
  const goToCompare = () => router.navigate(compareHrefFor(current) as Href);

  return (
    <View
      onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
      className="cm-rise h-full flex-row items-center gap-4 bg-surface-1 px-4"
      style={{ borderRadius: SHELL.radius }}>
      <View className="min-w-0 flex-1 basis-0 flex-row items-center">
        <NowPlayingChip
          title={current.pieceTitle}
          subtitle={
            restored
              ? t('이어 듣기 · {artist} · {sector}', {
                  artist: current.artistName,
                  sector: sectorName,
                })
              : `${current.artistName} · ${sectorName}`
          }
          rowKey={current.performanceId}
          coverSize={layout.cover ?? 0}
          cover={
            layout.cover ? (
              <PieceArt
                coverVideoId={current.videoId}
                fallbackImage={current.artistImageUrl}
                fallbackName={current.artistName}
                size={layout.cover}
                radius={6}
              />
            ) : null
          }
          playing={playing}
          onGoToCompare={goToCompare}
        />
      </View>
      <View className="shrink-0 items-center gap-1.5" style={{ width: layout.center }}>
        {movement && pillHere ? (
          <View
            pointerEvents="none"
            className="absolute inset-x-0 bottom-full z-raised mb-3 items-center">
            <HighlightPill view={movement} className="self-center shadow-lg" />
          </View>
        ) : null}
        <View className="flex-row items-center gap-4">
          {/* 좁으면 셔플·반복은 대기열 패널 위에만 둔다 */}
          {layout.modes ? <ShuffleButton /> : null}
          {/* 3초 넘게 들었으면 처음으로, 그 안이면 들은 순서의 이전 곡으로 */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={nav.prevLabel}
            onPress={() => comparePlayer.previous()}
            className="cm-press size-8 items-center justify-center rounded-full">
            <Icon
              as={SkipBackIcon}
              size={16}
              className="fill-foreground-muted text-foreground-muted"
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playing ? t('일시정지') : restored ? t('이어 듣기') : t('재생')}
            onPress={() => comparePlayer.togglePlay()}
            className="cm-press-solid size-8 items-center justify-center rounded-full bg-foreground">
            {playing ? (
              <Icon as={PauseIcon} size={15} className="fill-background text-background" />
            ) : (
              <PlayGlyph size={15} className="text-background" />
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={nav.nextLabel}
            disabled={!nav.hasNext}
            onPress={() => comparePlayer.next()}
            className={cn(
              'cm-press size-8 items-center justify-center rounded-full',
              !nav.hasNext && 'opacity-40'
            )}>
            <Icon
              as={SkipForwardIcon}
              size={16}
              className="fill-foreground-muted text-foreground-muted"
            />
          </Pressable>
          {layout.modes ? <RepeatButton /> : null}
        </View>
        {movement ? (
          <MovementScrub
            view={movement}
            leading={
              // 가운데 칸이 좁으면(셔플·반복을 접는 단계) 지금 악장 칩만 둬 막대 자리를 남긴다
              <MovementChips view={movement} currentOnly={!layout.modes} />
            }
          />
        ) : (
          <View className="w-full flex-row items-center gap-2.5">
            <Text variant="mono" className="w-10 text-right text-foreground-muted">
              {clipClock(shownSeconds * 1000)}
            </Text>
            <ScrubBar
              value={duration > 0 ? progress.current / duration : 0}
              onScrub={setScrub}
              onCommit={(value) => {
                setScrub(null);
                comparePlayer.seek(value * duration);
              }}
              label={t('재생 위치')}
              valueText={(value) =>
                `${clipClock(value * duration * 1000)} / ${clipClock(duration * 1000)}`
              }
              step={duration > 0 ? 5 / duration : 0.05}
              disabled={duration <= 0}
              tooltip
            />
            <Text variant="mono" className="w-10 text-foreground-muted">
              {clipClock(duration * 1000)}
            </Text>
          </View>
        )}
      </View>
      <View className="min-w-0 flex-1 basis-0 flex-row items-center justify-end gap-2.5">
        <VolumeControl width={layout.volume} />
        <QueueButton />
        <FullscreenButton onGoToCompare={goToCompare} />
        <MoreMenu track={current} />
      </View>
    </View>
  );
}

/**
 * 왼쪽 지금 곡 칩. 표지를 누르면 그 비교 화면으로 가 같은 자리에서 이어진다.
 * 같은 곡을 연주한 사람이 둘 이상이면 제목 쪽을 눌러 「연주자 변경」 목록을 열고, 아니면 제목도 비교 화면으로 간다
 */
function NowPlayingChip({
  title,
  subtitle,
  rowKey,
  cover,
  coverSize,
  playing,
  onGoToCompare,
}: {
  title: string;
  subtitle: string;
  rowKey: number;
  cover: React.ReactNode;
  /** 표지 한 변(px). 목록을 칩 왼쪽 끝에 맞추는 데 쓴다 */
  coverSize: number;
  playing: boolean;
  onGoToCompare: () => void;
}) {
  useLocale();
  const switchable = useCanSwitchPerformer();
  const [open, setOpen] = React.useState(false);
  // 곡이 바뀌어 연주자가 한 명뿐이면 열어 둔 목록을 닫는다. 연 상태를 남겨 두면 나중에 둘 이상인 곡에서 저절로 열린다
  if (open && !switchable) setOpen(false);
  const text = (
    <>
      <View className="flex-row items-center gap-1.5">
        <Equalizer playing={playing} size={11} />
        <Text
          numberOfLines={1}
          className={cn(
            'shrink text-body-sm font-semibold text-foreground',
            !switchable && 'web:group-hover:underline'
          )}>
          {title}
        </Text>
      </View>
      <View className="flex-row items-center gap-1">
        <Text variant="caption" numberOfLines={1} className="shrink">
          {subtitle}
        </Text>
        {switchable ? (
          <Icon as={ChevronsUpDownIcon} size={12} className="text-foreground-subtle" />
        ) : null}
      </View>
    </>
  );
  return (
    <View
      className={cn(
        '-ml-1 min-w-0 max-w-full flex-row items-center gap-3 rounded-[10px] py-1 pl-1 pr-3 web:transition-colors web:duration-fast web:hover:bg-surface-2',
        open && 'bg-surface-2'
      )}>
      {cover ? (
        <Pressable
          onPress={onGoToCompare}
          accessibilityRole="link"
          accessibilityLabel={t('{title} 비교 화면으로', { title })}>
          {cover}
        </Pressable>
      ) : null}
      {/* 곡·연주자가 바뀌면 글자가 아래에서 살짝 올라오며 바뀐다 */}
      {switchable ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Pressable
                key={rowKey}
                accessibilityRole="button"
                aria-expanded={open}
                accessibilityLabel={t('{title}, 연주자 변경', { title })}
                className="cm-row-in min-w-0 max-w-[220px] shrink"
              />
            }>
            {text}
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="start"
            // 목록 왼쪽을 제목이 아니라 칩 왼쪽 끝(안쪽 여백 4 + 표지 + 간격 12)에 맞춘다
            alignOffset={coverSize > 0 ? -(coverSize + 16) : -4}
            sideOffset={14}
            // 연주자가 많으면 창 높이 안에서 스크롤한다
            className="max-h-[var(--available-height)] w-[248px] gap-0 overflow-y-auto rounded-xl border-border-strong bg-surface-2 p-1.5 shadow-2xl shadow-black/50">
            <PerformerSwitch size="compact" />
          </PopoverContent>
        </Popover>
      ) : (
        <Pressable
          key={rowKey}
          onPress={onGoToCompare}
          accessibilityRole="link"
          className="cm-row-in group min-w-0 max-w-[220px] shrink">
          {text}
        </Pressable>
      )}
    </View>
  );
}

/** 전체 화면. 비교 화면 밖에서 누르면 그 화면으로 가면서 띄운다 */
function FullscreenButton({ onGoToCompare }: { onGoToCompare: () => void }) {
  const onPage = useComparePlayer((state) => state.surface === 'slot');
  return (
    <Pressable
      onPress={() => {
        // 누른 그 자리에서 청해야 브라우저가 받아 준다. 조작부는 비교 화면이 그리므로 그 화면으로 간다
        comparePlayer.requestFullscreen();
        if (!onPage) onGoToCompare();
      }}
      accessibilityRole="button"
      accessibilityLabel={onPage ? t('전체 화면 (F)') : t('전체 화면')}
      className="cm-press size-8 shrink-0 items-center justify-center rounded-full">
      <Icon as={MaximizeIcon} size={16} className="text-foreground-muted" />
    </Pressable>
  );
}

/** 자주 쓰지 않는 동작 모음: YouTube 원본, 플레이어 닫기 */
function MoreMenu({ track }: { track: ComparePlayerTrack }) {
  const [open, setOpen] = React.useState(false);
  const watchUrl = youtubeWatchUrl(track) ?? null;
  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('menu::더 보기')}
            className={cn(
              'cm-press size-8 shrink-0 items-center justify-center rounded-full',
              open && 'bg-surface-2'
            )}
          />
        }>
        <Icon as={MoreHorizontalIcon} size={16} className="text-foreground-muted" />
      </PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={10} className="w-60 gap-0 p-1.5">
        {watchUrl ? (
          <MenuRow
            icon={ExternalLinkIcon}
            label={t('YouTube 원본 새 창으로')}
            onPress={run(() => void Linking.openURL(watchUrl))}
          />
        ) : null}
        <View className="my-1 h-px bg-border" />
        <MenuRow
          icon={XIcon}
          label={t('플레이어 닫기')}
          onPress={run(() => comparePlayer.close())}
        />
      </PopoverContent>
    </Popover>
  );
}

function MenuRow({
  icon,
  label,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="h-9 flex-row items-center gap-2.5 rounded-md px-2.5 web:hover:bg-surface-2">
      <Icon as={icon} size={15} className="text-foreground-muted" />
      <Text numberOfLines={1} className="flex-1 text-body-sm text-foreground">
        {label}
      </Text>
    </Pressable>
  );
}
