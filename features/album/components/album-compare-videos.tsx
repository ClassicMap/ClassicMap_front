import { Chip } from '@/components/ui/chip';
import { EntityThumb } from '@/components/shared/entity-thumb';
import { Icon } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { primaryCredit, sortComparisonSectors } from '@/lib/data/comparison';
import { t, useLocale } from '@/lib/i18n';
import { isPlayablePerformance } from '@/lib/player/compare-track';
import { useRecordingVideos } from '@/lib/query/hooks/use-album-links';
import {
  useAllSectorPerformances,
  usePieceComparisonSectors,
} from '@/lib/query/hooks/use-comparison-performances';
import type {
  ComparisonPerformance,
  ComparisonSector,
  RecordingVideoPerformance,
} from '@/types/models';
import { ChevronRightIcon, PlayIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

/** 레퍼토리 담은 연주를 열 때와 같은 주소: 그 구간에서 그 연주를 고른 채 비교 화면을 연다 */
function compareHref(performance: ComparisonPerformance): string {
  return `/compare?composerId=${performance.composerId}&pieceId=${performance.pieceId}&sectorId=${performance.sectorId}&performanceId=${performance.id}`;
}

/** 한 영상(같은 작품·같은 YouTube 영상)의 연주들. 트랙이 아니라 이 단위로 묶어 보인다 */
function groupByVideo(
  performances: readonly RecordingVideoPerformance[]
): RecordingVideoPerformance[][] {
  const groups = new Map<string, RecordingVideoPerformance[]>();
  for (const performance of performances) {
    const key = `${performance.pieceId}:${performance.videoId}`;
    const group = groups.get(key);
    if (group) group.push(performance);
    else groups.set(key, [performance]);
  }
  return [...groups.values()];
}

interface AlbumCompareVideosProps {
  recordingId: number;
  /** 넓은 창이면 머리 줄 오른쪽에 「비교 화면」 바로가기를 둔다 */
  wide: boolean;
  /** 창을 닫고 이 주소로 간다 */
  onNavigate: (href: string) => void;
}

/**
 * 앨범 창의 「비교해서 듣기」: 이 앨범이 쓰인 비교 영상과 구간. 이어진 영상이 없으면 아무것도 그리지 않는다
 */
export function AlbumCompareVideos({ recordingId, wide, onNavigate }: AlbumCompareVideosProps) {
  useLocale();
  const videos = useRecordingVideos(recordingId).data;
  const groups = React.useMemo(() => groupByVideo(videos ?? []), [videos]);
  if (groups.length === 0) return null;
  return (
    <View className="mt-4">
      <Text variant="caption" className="mb-2 font-semibold text-foreground-subtle">
        {t('비교해서 듣기')}
      </Text>
      <View className="gap-2">
        {groups.map((group) => (
          <VideoGroup
            key={`${group[0].pieceId}:${group[0].videoId}`}
            performances={group}
            wide={wide}
            onNavigate={onNavigate}
          />
        ))}
      </View>
    </View>
  );
}

interface LinkedChip {
  sector: ComparisonSector;
  performance: ComparisonPerformance;
}

function VideoGroup({
  performances,
  wide,
  onNavigate,
}: {
  performances: readonly RecordingVideoPerformance[];
  wide: boolean;
  onNavigate: (href: string) => void;
}) {
  useLocale();
  const pieceId = performances[0].pieceId;
  const sectorsQuery = usePieceComparisonSectors(pieceId);
  // 비교 화면과 같은 캐시라 구간을 누르고 넘어가면 바로 그린다
  const sectorIds = React.useMemo(
    () => [...new Set(performances.map((performance) => performance.sectorId))],
    [performances]
  );
  const sectorPerformances = useAllSectorPerformances(sectorIds);
  const loading = sectorsQuery.isLoading || sectorPerformances.some((query) => query.isLoading);

  const linked = new Map<number, ComparisonPerformance>();
  for (const query of sectorPerformances) {
    for (const performance of query.data ?? []) {
      if (!isPlayablePerformance(performance)) continue;
      if (performances.some((item) => item.performanceId === performance.id)) {
        linked.set(performance.sectorId, performance);
      }
    }
  }
  // 공개 구간 순서대로. 공개 구간 목록에 없는 구간은 버린다
  const chips: LinkedChip[] = sortComparisonSectors(sectorsQuery.data ?? []).flatMap((sector) => {
    const performance = linked.get(sector.id);
    return performance ? [{ sector, performance }] : [];
  });

  if (chips.length === 0) {
    return loading ? <Skeleton className="h-[108px] w-full rounded-xl" /> : null;
  }

  const head = chips[0].performance;
  const credit = primaryCredit(head);
  const performer = credit?.artistName ?? t('연주자 정보 없음');
  return (
    <View className="gap-3 rounded-xl border border-border bg-surface-1 p-3.5">
      <View className="flex-row items-center gap-3">
        <EntityThumb name={performer} image={credit?.imageUrl ?? null} shape="circle" size={36} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-body-sm font-semibold text-foreground">
            {head.pieceTitle}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {t('{composer} · {performer} 연주 영상', {
              composer: head.composerName,
              performer,
            })}
          </Text>
        </View>
        {wide ? (
          <Pressable
            onPress={() => onNavigate(compareHref(head))}
            accessibilityRole="link"
            accessibilityLabel={t('{title} 비교 화면으로', { title: head.pieceTitle })}
            className="flex-row items-center gap-0.5 rounded-sm px-1 py-1 web:hover:opacity-80">
            <Text variant="caption" className="font-semibold text-primary">
              {t('비교 화면')}
            </Text>
            <Icon as={ChevronRightIcon} size={14} className="text-primary" />
          </Pressable>
        ) : null}
      </View>
      <View className="flex-row flex-wrap gap-2">
        {chips.map(({ sector, performance }) => (
          <Chip
            key={sector.id}
            size="sm"
            label={sector.sectorName}
            accessibilityRole="link"
            accessibilityLabel={t('비교 화면에서 {performer} 연주 {sector} 듣기', {
              performer,
              sector: sector.sectorName,
            })}
            onPress={() => onNavigate(compareHref(performance))}
            leading={<Icon as={PlayIcon} size={10} className="fill-primary text-primary" />}
          />
        ))}
      </View>
      <Text variant="caption" className="text-foreground-subtle">
        {t('구간을 누르면 비교 화면에서 이 연주가 그 구간부터 나옵니다.')}
      </Text>
    </View>
  );
}
