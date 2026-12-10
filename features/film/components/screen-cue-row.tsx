import { Button } from '@/components/ui/button';
import { ExpandableText } from '@/components/ui/expandable-text';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { ServiceLogo, ServiceLogoFor } from '@/components/shared/service-logo';
import {
  approxTimeText,
  episodeText,
  SCREEN_USAGE_LABELS,
  noListenText,
  youtubeClipUrl,
} from '@/features/film/lib/labels';
import { SceneClipEmbed } from '@/features/film/components/scene-clip-embed';
import { useLeadPerformance } from '@/features/film/hooks/use-lead-performance';
import type { PlaylistItem } from '@/lib/player/compare-player-store';
import type { ScreenCue, ScreenStreamingLinks } from '@/types/models';
import { getLocale, t, useLocale } from '@/lib/i18n';
import { THEME } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Alert } from '@/lib/utils/alert';
import { go } from '@/lib/navigation/go';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  ExternalLinkIcon,
  PauseIcon,
  PlayIcon,
} from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';

function openExternal(url: string) {
  Linking.openURL(url).catch(() => {
    Alert.alert(t('링크를 열지 못했어요'), t('잠시 뒤 다시 시도해 주세요.'));
  });
}

const PLATFORM_LINKS: { key: keyof ScreenStreamingLinks; label: string }[] = [
  { key: 'appleMusicUrl', label: 'Apple Music' },
  { key: 'spotifyUrl', label: 'Spotify' },
  { key: 'youtubeMusicUrl', label: 'YouTube Music' },
];

/** 넓은 화면 표의 칸 너비. 회차·때 칸은 고정, 곡·장면은 나눠 쓴다 */
export const CUE_TABLE_COLUMNS = { when: 76, work: 2, scene: 3 } as const;

/** 곡 줄 '때' 칸: "2화 · 1시간 12분쯤". 모르면 null */
export function cueWhenText(cue: ScreenCue): string | null {
  const when = [episodeText(cue.episodeLabel), approxTimeText(cue.approxAtSec)].filter(Boolean);
  return when.length > 0 ? when.join(' · ') : null;
}

interface ScreenCueRowProps {
  cue: ScreenCue;
  /** 넓은 화면이면 표의 한 줄(회 | 곡 | 장면), 좁으면 그림 없는 글 카드 */
  wide: boolean;
  /** 작품 페이지에서 들을 수 있는 곡들과 이 곡의 자리. 바로 듣기를 누르면 이 목록이 재생 목록이 된다 */
  playlist?: { items: readonly PlaylistItem[]; index: number; name?: string };
  /** 장면 영상을 펼쳤는지. 작품 페이지가 한 번에 한 줄만 펼치게 정한다 */
  clipOpen: boolean;
  onToggleClip: () => void;
}

/** 작품 페이지 곡 목록의 한 줄. 그림 없이 회차·곡·쓰임·장면 글과 듣기를 둔다 */
export function ScreenCueRow({ cue, wide, playlist, clipOpen, onToggleClip }: ScreenCueRowProps) {
  useLocale();
  const { colorScheme } = useColorScheme();
  const [showEvidence, setShowEvidence] = React.useState(false);
  const when = cueWhenText(cue);
  // 그 장면이 그대로 담긴 권리자 클립만 곡 줄 안에서 재생한다
  const clip = cue.officialClip?.match === 'scene' ? cue.officialClip : null;
  const clipShown = clipOpen && clip !== null;
  // 쓰임을 모르는 곡(usage null)은 쓰임 라벨 없이 편곡 여부만 둔다
  const usage = [
    cue.usage ? t(SCREEN_USAGE_LABELS[cue.usage]) : null,
    cue.arranged ? t('cue::편곡') : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const meta = [when, usage].filter(Boolean).join(' · ');

  const work = (
    <View className="min-w-0">
      <Text className="text-body font-bold text-foreground">
        {cue.composerName} · {cue.workTitle}
      </Text>
      {cue.partLabel ? (
        <Text variant="caption" className="mt-0.5">
          {cue.partLabel}
        </Text>
      ) : null}
      {wide && usage ? (
        <Text variant="micro" className="mt-1 font-semibold text-primary">
          {usage}
        </Text>
      ) : null}
    </View>
  );

  const scene = (
    <View className="min-w-0 gap-2.5">
      {/* 장면을 모르는 곡은 곡과 듣기만 둔다 */}
      {cue.sceneNote ? (
        <ExpandableText
          text={cue.sceneNote}
          lines={3}
          variant="bodySm"
          className="text-foreground-muted"
          // 곡 줄은 카드 없이 화면 바탕 위에 있다
          fadeColor={THEME[colorScheme === 'dark' ? 'dark' : 'light'].background}
        />
      ) : null}
      <ListenAction cue={cue} playlist={playlist} />
      <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
        {clip ? (
          <Pressable
            onPress={onToggleClip}
            accessibilityRole="button"
            accessibilityState={{ expanded: clipShown }}
            accessibilityLabel={t('{work} 장면 영상', { work: cue.workTitle })}
            className="flex-row items-center gap-1.5 py-1">
            <ServiceLogo service="youtube" size={14} />
            <Text className="text-label font-semibold text-foreground">{t('장면 영상')}</Text>
            <Icon
              as={clipShown ? ChevronUpIcon : ChevronDownIcon}
              size={14}
              className="text-foreground-muted"
            />
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => setShowEvidence((value) => !value)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showEvidence }}
          className="flex-row items-center gap-1 py-1">
          <Text variant="micro">{t('근거 {count}개', { count: cue.evidence.length })}</Text>
          <Icon
            as={showEvidence ? ChevronUpIcon : ChevronDownIcon}
            size={12}
            className="text-foreground-subtle"
          />
        </Pressable>
      </View>
    </View>
  );

  const details =
    (clipShown && clip) || showEvidence ? (
      <View className={cn('mt-3 gap-4', wide && 'pl-[92px]')}>
        {clipShown && clip ? (
          <View className="max-w-[560px] gap-1.5">
            <SceneClipEmbed videoId={clip.videoId} startSec={clip.startSec} title={clip.title} />
            <Pressable
              onPress={() => openExternal(youtubeClipUrl(clip.videoId, clip.startSec))}
              accessibilityRole="link"
              accessibilityLabel={t('YouTube {channel}에서 장면 보기', { channel: clip.channel })}
              className="flex-row items-center gap-1.5 self-start py-1">
              <ServiceLogo service="youtube" size={12} />
              <Text variant="micro" numberOfLines={1} className="shrink">
                YouTube · {clip.channel} · {clip.title}
              </Text>
            </Pressable>
          </View>
        ) : null}
        {showEvidence ? <EvidenceList cue={cue} /> : null}
      </View>
    ) : null;

  if (wide) {
    return (
      <View className="border-b border-border py-4">
        <View className="flex-row gap-4">
          <Text
            variant="caption"
            style={{ width: CUE_TABLE_COLUMNS.when }}
            className="pt-0.5 text-foreground-muted">
            {when ?? '—'}
          </Text>
          <View style={{ flex: CUE_TABLE_COLUMNS.work }} className="min-w-0">
            {work}
          </View>
          <View style={{ flex: CUE_TABLE_COLUMNS.scene }} className="min-w-0">
            {scene}
          </View>
        </View>
        {details}
      </View>
    );
  }

  return (
    <View className="gap-2.5 border-b border-border py-4">
      {meta ? (
        <Text variant="micro" numberOfLines={1} className="font-semibold text-primary">
          {meta}
        </Text>
      ) : null}
      {work}
      {scene}
      {details}
    </View>
  );
}

function EvidenceList({ cue }: { cue: ScreenCue }) {
  useLocale();
  return (
    <View className="gap-2">
      {cue.evidence.map((item) => (
        <Pressable
          key={item.url}
          onPress={() => openExternal(item.url)}
          accessibilityRole="link"
          className="flex-row gap-2">
          <Text
            variant="micro"
            className={cn('font-semibold', getLocale() === 'en' ? 'w-16' : 'w-8')}>
            {item.grade === '1' ? t('cue::1차') : t('cue::2차')}
          </Text>
          <View className="min-w-0 flex-1">
            <Text variant="micro" className="text-foreground-muted">
              {item.note}
            </Text>
            <Text variant="micro" numberOfLines={1} className="text-primary">
              {item.url.replace(/^https?:\/\/(www\.)?/, '')}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/** 들을 길: 같은 대목 비교 → 같은 곡 비교 → 스트리밍 링크 → 없음 */
function ListenAction({
  cue,
  playlist,
}: {
  cue: ScreenCue;
  playlist?: { items: readonly PlaylistItem[]; index: number; name?: string };
}) {
  useLocale();
  const listen = cue.listen;
  if (listen.kind === 'sector' || listen.kind === 'piece') {
    return (
      <QuickListen
        cue={cue}
        sectorId={listen.kind === 'sector' ? listen.sectorId : undefined}
        playlist={playlist}
      />
    );
  }
  if (listen.kind === 'external') {
    const links = PLATFORM_LINKS.flatMap((platform) => {
      const url = listen.links[platform.key];
      return url ? [{ label: platform.label, url }] : [];
    });
    return (
      <View className="flex-row flex-wrap gap-2">
        {links.map((link) => (
          <Pressable
            key={link.label}
            onPress={() => openExternal(link.url)}
            accessibilityRole="link"
            className="h-9 flex-row items-center gap-1.5 rounded-full border border-border-strong px-3 active:bg-surface-2 web:hover:bg-surface-2">
            <ServiceLogoFor label={link.label} size={14} />
            <Text className="text-label font-semibold text-foreground">
              {t('{label}에서 듣기', { label: link.label })}
            </Text>
            <Icon as={ExternalLinkIcon} size={12} className="text-foreground-subtle" />
          </Pressable>
        ))}
      </View>
    );
  }
  return <Text variant="micro">{t(noListenText(cue))}</Text>;
}

/**
 * 대표 연주를 아래 재생바에서 바로 튼다. 작품 페이지의 곡들이 재생 목록이 되어 끝나면 다음 곡으로 이어진다.
 * 영화에 나온 대목과 같은 구간이 없으면 같은 곡의 다른 구간 대표 연주를 들려준다
 */
function QuickListen({
  cue,
  sectorId,
  playlist,
}: {
  cue: ScreenCue;
  sectorId?: number;
  playlist?: { items: readonly PlaylistItem[]; index: number; name?: string };
}) {
  useLocale();
  const sameSector = sectorId !== undefined;
  const lead = useLeadPerformance(cue.pieceId, sectorId, playlist);
  const action = lead.playing ? t('cue::일시정지') : t('cue::바로 듣기');
  const playLabel = lead.loading
    ? t('연주 불러오는 중…')
    : !lead.lead
      ? t('지금 바로 들을 연주가 없어요')
      : lead.artistName
        ? `${action} · ${lead.artistName}`
        : action;
  const playA11yLabel = !lead.lead
    ? undefined
    : lead.artistName
      ? t('{work} {artist} 연주 {action}', { work: cue.workTitle, artist: lead.artistName, action })
      : t('{work} 대표 연주 {action}', { work: cue.workTitle, action });
  const openCompare = () => {
    if (cue.composerId === null || cue.pieceId === null) return;
    const params = new URLSearchParams({
      composerId: String(cue.composerId),
      pieceId: String(cue.pieceId),
    });
    const target = lead.sectorId ?? sectorId;
    if (target) params.append('sectorId', String(target));
    go(`/compare?${params.toString()}`);
  };
  return (
    <View className="gap-1.5">
      <View className="flex-row flex-wrap items-center gap-2">
        <Button
          size="sm"
          className="h-9 max-w-full flex-row gap-1.5 rounded-full px-3.5"
          disabled={!lead.lead}
          onPress={lead.toggle}
          accessibilityLabel={playA11yLabel}>
          {lead.lead ? (
            <Icon
              as={lead.playing ? PauseIcon : PlayIcon}
              size={14}
              className="fill-primary-foreground text-primary-foreground"
            />
          ) : null}
          <Text className="shrink font-semibold text-primary-foreground" numberOfLines={1}>
            {playLabel}
          </Text>
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-9 flex-row gap-0.5 rounded-full px-3.5"
          onPress={openCompare}
          accessibilityLabel={t('{work} 다른 연주와 비교', { work: cue.workTitle })}>
          <Text className="font-semibold text-foreground">
            {sameSector && lead.performanceCount > 1
              ? t('비교 · {count}개', { count: lead.performanceCount })
              : t('cue::비교')}
          </Text>
          <Icon as={ChevronRightIcon} size={14} className="text-foreground" />
        </Button>
      </View>
      {sameSector ? null : (
        <Text variant="micro">
          {t('영화에 나온 대목은 아직 비교 구간이 없어 다른 구간을 들려줘요.')}
        </Text>
      )}
    </View>
  );
}
