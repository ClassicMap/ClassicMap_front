import { SectionStaff } from '@/features/compare/components/section-staff';
import { SectorTypeBadge } from '@/features/compare/components/sector-guide';
import { useFileLengthShown } from '@/features/compare/hooks/use-file-length-shown';
import { useStaffModel } from '@/features/compare/hooks/use-staff-model';
import { stepSector } from '@/features/compare/lib/staff-layout';
import {
  type MovementNotation,
  meterLabel,
  tempoOf,
  tonalityLabel,
} from '@/features/compare/lib/staff-notation';
import { ScrollShelf } from '@/components/shared/shelf';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { isWholeWorkSector } from '@/lib/data/comparison';
import { fileMediaOf } from '@/lib/data/shown-length';
import { t, useLocale } from '@/lib/i18n';
import { usePieceParts } from '@/lib/query/hooks/use-pieces';
import { cn } from '@/lib/utils';
import type { ComparisonPerformance, ComparisonSector, Tonality } from '@/types/models';
import {
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
} from 'lucide-react-native';
import * as React from 'react';
import { Pressable, ScrollView, View } from 'react-native';

interface SectorPickerProps {
  /** 보여 줄 차례로 정렬한 구간 */
  sectors: readonly ComparisonSector[];
  activeSectorId?: number;
  /** 기준 연주. 이 연주가 실린 영상(전곡 모드는 원본 파일)의 시각으로 구간을 놓는다 */
  reference?: ComparisonPerformance;
  pieceTonality: Tonality | null | undefined;
  variant: 'wide' | 'narrow';
  /** 구간마다 적는 연주 수 */
  countOf: (sector: ComparisonSector) => number;
  onSelect: (sectorId: number) => void;
  /** 전곡 모드 시간 축을 누르면 기준 연주를 원본 좌표 초부터 작품 창으로 튼다 */
  onSeekSource?: (performance: ComparisonPerformance, sourceSec: number) => void;
  /** 넓은 화면: 구간 줄 오른쪽(넘김·1:1·크게 보기) */
  trailing?: React.ReactNode;
}

/**
 * 구간 고르기. 칩 줄 대신 오선을 쓴다: 칸을 누르면 그 구간, 아래 줄은 [전곡] · ‹ › · 고른 구간 이름.
 * 오선에 못 올리는 구간(다른 영상에서 온 구간)만 오선 아래 「오선 밖」 칩으로 남기고,
 * 오선을 아예 못 그리면 예전 칩 줄로 되돌린다
 */
export function SectorPicker({
  sectors,
  activeSectorId,
  reference,
  pieceTonality,
  variant,
  countOf,
  onSelect,
  onSeekSource,
  trailing,
}: SectorPickerProps) {
  useLocale();
  const state = useStaffModel(sectors, activeSectorId, reference);
  const fileShown = useFileLengthShown();
  const referenceMedia = reference ? fileMediaOf(reference, fileShown) : null;
  // 시간 축의 악장 안 비율 → 기준 연주 원본 좌표 초. 칸은 작품 창 안으로 자른 악장이다.
  // 넓은 화면만: 좁은 화면은 칸이 작아 구간을 고르려다 재생되기 쉬워 칸을 누르면 구간을 고른다
  const seek =
    variant === 'wide' && onSeekSource && reference && referenceMedia
      ? (partId: number, fraction: number) => {
          const part = referenceMedia.parts.find((item) => item.partId === partId);
          if (!part) return;
          const start = Math.max(part.startMs, referenceMedia.work.startMs);
          const end = Math.min(part.endMs, referenceMedia.work.endMs);
          if (end <= start) return;
          onSeekSource(reference, (start + fraction * (end - start)) / 1000);
        }
      : undefined;
  const pieceId = sectors[0]?.pieceId ?? 0;
  const partsQuery = usePieceParts(pieceId, pieceId > 0);

  const notation = React.useMemo(() => {
    const map = new Map<number, MovementNotation & { tempo: string | null }>();
    const named = state.status === 'ready' ? state.parts : new Map();
    for (const part of partsQuery.data ?? []) {
      map.set(part.id, {
        tempo: tempoOf(named.get(part.id)),
        tonality: part.tonality,
        meter: part.meter,
      });
    }
    for (const [partId, part] of named) {
      if (!map.has(partId)) map.set(partId, { tempo: tempoOf(part), tonality: null, meter: null });
    }
    return map;
  }, [partsQuery.data, state]);

  // 조·박자는 구간이 실제로 걸린 악장(notationPartId) 값, 빠르기말은 최상위 악장 값
  const notationOf = (sector: ComparisonSector) =>
    sector.part ? notation.get(sector.part.notationPartId ?? sector.part.partId) : undefined;
  const tonalityOf = (sector: ComparisonSector) =>
    sector.part ? (notationOf(sector)?.tonality ?? null) : (pieceTonality ?? null);
  // 툴팁·aria-label·아래 정보 줄이 같은 말: 빠르기말 · 조 · 박자 · 연주 N
  const fullInfo = (sector: ComparisonSector) => {
    const movement = sector.part ? notation.get(sector.part.partId) : undefined;
    const meter = notationOf(sector)?.meter;
    const tonality = tonalityOf(sector);
    return [
      movement?.tempo ?? tempoOf(sector.part),
      tonality ? tonalityLabel(tonality) : null,
      meter ? meterLabel(meter) : null,
      t('연주 {count}', { count: countOf(sector) }),
    ]
      .filter(Boolean)
      .join(' · ');
  };

  const whole = sectors.find(isWholeWorkSector);
  const order = sectors.filter((sector) => !isWholeWorkSector(sector)).map((sector) => sector.id);
  const active = sectors.find((sector) => sector.id === activeSectorId);

  // 오선을 못 그리면 예전 칩 줄(안전망). 구간이 여럿이면 받는 동안에도 칩 줄을 둔다:
  // 여럿인 작품은 대개(23곡 중 16곡) 한 영상에 구간 하나만 실려 칩 줄로 끝나서, 빈 오선이 떴다가 바뀌지 않게
  if (state.status === 'none' || (state.status === 'loading' && order.length >= 2)) {
    const chips = sectors.map((sector) => (
      <Chip
        key={sector.id}
        label={sector.sectorName}
        count={countOf(sector)}
        trailing={<SectorTypeBadge sector={sector} />}
        selected={sector.id === activeSectorId}
        onPress={() => onSelect(sector.id)}
      />
    ));
    return variant === 'wide' ? (
      <View className="mt-2 flex-row items-center gap-4">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="min-w-0 flex-1"
          contentContainerClassName="gap-2">
          {chips}
        </ScrollView>
        {trailing}
      </View>
    ) : (
      <ScrollShelf className="mt-1" gap={8}>
        {chips}
      </ScrollShelf>
    );
  }

  const model = state.status === 'ready' ? state.model : null;
  const offStaff = (model?.offStaff ?? [])
    .map((id) => sectors.find((sector) => sector.id === id))
    .filter((sector): sector is ComparisonSector => sector !== undefined);
  // 고를 게 하나뿐이면 ‹ › 도 이름 줄도 없이 오선과 칸 아래 이름만
  const navigable = order.length >= 2 || whole !== undefined;
  const step = (direction: 1 | -1) => {
    const next = stepSector(order, activeSectorId, direction);
    if (next !== undefined) onSelect(next);
  };
  const wide = variant === 'wide';

  const wholeButton = whole ? (
    <Pressable
      onPress={() => onSelect(whole.id)}
      accessibilityRole="button"
      accessibilityState={{ selected: whole.id === activeSectorId }}
      accessibilityLabel={whole.sectorName}
      className={cn(
        'shrink-0 items-center justify-center rounded-full border px-3.5',
        wide ? 'h-8 max-w-[240px]' : 'h-11 max-w-[128px]',
        whole.id === activeSectorId
          ? 'border-primary bg-primary-muted'
          : 'border-border-strong web:hover:bg-surface-2'
      )}>
      {/* 전곡 구간이 특정 악장을 가리키면(그 악장 전체) 구간 이름을 쓴다 */}
      <Text numberOfLines={1} className="text-label font-semibold text-foreground">
        {whole.part ? whole.sectorName : t('전곡')}
      </Text>
    </Pressable>
  ) : null;
  const stepButton = (direction: 1 | -1) =>
    order.length >= 2 ? (
      <Pressable
        onPress={() => step(direction)}
        accessibilityRole="button"
        accessibilityLabel={direction < 0 ? t('이전 구간') : t('다음 구간')}
        className={cn(
          'shrink-0 items-center justify-center rounded-full border border-border web:hover:bg-surface-2',
          wide ? 'size-8' : 'size-11'
        )}>
        <Icon
          as={direction < 0 ? ChevronLeftIcon : ChevronRightIcon}
          size={wide ? 16 : 18}
          className="text-foreground-muted"
        />
      </Pressable>
    ) : null;
  const activeName = active ? (
    wide ? (
      <View className="ml-1.5 min-w-0 shrink flex-row items-baseline gap-2">
        <Text
          numberOfLines={1}
          className="shrink-0 text-body-sm font-semibold text-foreground"
          style={{ maxWidth: '60%' }}>
          {active.sectorName}
        </Text>
        <Text numberOfLines={1} className="min-w-0 shrink text-caption text-foreground-subtle">
          {fullInfo(active)}
        </Text>
      </View>
    ) : (
      <View className="min-w-0 flex-1 items-center gap-0.5">
        <Text numberOfLines={1} className="max-w-full text-body-sm font-semibold text-primary">
          {active.sectorName}
        </Text>
        <Text numberOfLines={1} className="max-w-full text-caption text-foreground-subtle">
          {fullInfo(active)}
        </Text>
      </View>
    )
  ) : null;

  return (
    <View>
      <View>
        <SectionStaff
          model={model}
          sectors={sectors}
          notation={notation}
          pieceTonality={pieceTonality}
          activeSectorId={activeSectorId}
          variant={variant}
          labels={wide ? 'all' : navigable ? 'none' : 'selected'}
          countOf={countOf}
          infoOf={fullInfo}
          onSelect={onSelect}
          onSeek={seek}
        />
      </View>
      {offStaff.length > 0 ? (
        <View className="mt-1 flex-row flex-wrap items-center gap-2">
          <Text variant="caption" className="text-foreground-subtle">
            {t('오선 밖')}
          </Text>
          {offStaff.map((sector) => (
            <Chip
              key={sector.id}
              label={sector.sectorName}
              count={countOf(sector)}
              trailing={<SectorTypeBadge sector={sector} />}
              selected={sector.id === activeSectorId}
              onPress={() => onSelect(sector.id)}
              accessibilityLabel={`${sector.sectorName}, ${fullInfo(sector)}`}
            />
          ))}
        </View>
      ) : null}
      {wide ? (
        // 대기열을 열어 폭이 좁아지면 이름 자리가 280px 아래로 줄지 않게 오른쪽 단추 묶음을 다음 줄로 내린다
        <View className="mt-2 flex-row flex-wrap items-center gap-x-4 gap-y-2">
          <View className="min-w-[280px] flex-1 flex-row items-center gap-1.5">
            {wholeButton}
            {stepButton(-1)}
            {stepButton(1)}
            {navigable ? activeName : null}
          </View>
          {trailing ? (
            <View className="ml-auto flex-row items-center gap-4">{trailing}</View>
          ) : null}
        </View>
      ) : navigable ? (
        <View className="mt-1 flex-row items-center gap-2">
          {wholeButton}
          {stepButton(-1)}
          {activeName}
          {stepButton(1)}
        </View>
      ) : null}
    </View>
  );
}
