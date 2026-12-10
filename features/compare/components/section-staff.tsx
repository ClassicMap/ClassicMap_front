import { NotationGlyphRun } from '@/features/compare/components/notation-glyph';
import { SectorTypeBadge } from '@/features/compare/components/sector-guide';
import { useStaffPlayhead } from '@/features/compare/hooks/use-staff-playhead';
import {
  insetSpan,
  labelSlots,
  paintSpans,
  type StaffModel,
} from '@/features/compare/lib/staff-layout';
import { clipClock } from '@/lib/data/comparison';
import {
  type GlyphRun,
  type MovementNotation,
  movementChange,
  staffHead,
  staffSignatures,
} from '@/features/compare/lib/staff-notation';
import { Text } from '@/components/ui/text';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ComparisonSector, Tonality } from '@/types/models';
import * as React from 'react';
import { type GestureResponderEvent, Platform, Pressable, View } from 'react-native';

/** 줄 간격. 좁은 화면은 칸이 좁아 촘촘하게 */
const LINE_GAP = { wide: 8, narrow: 6 } as const;
/** 오선 위 빠르기말 줄 */
const TEMPO_HEIGHT = { wide: 18, narrow: 16 } as const;
/** 칸 눌림 자리 높이. 칸이 좁아도 위아래로 넉넉히 잡는다 */
const HIT_HEIGHT = 44;
/** 칸 아래 이름 줄: 오선과 띄우는 틈, 이름 줄까지 포함한 아래 여백(글자 14px + 아래 숨 쉴 자리) */
const LABEL_GAP = 8;
const LABEL_ROW = LABEL_GAP + 14 + 8;
/** 오선 오른쪽 끝 여백: 칠 면은 끝세로줄의 얇은 줄(오른쪽 6px)에서 멈춘다 */
const RIGHT_PAD = 7;
/** 빠르기말은 시스템 세리프 이탤릭. 웹폰트를 더 받지 않는다 */
const SERIF = Platform.select({
  web: 'Georgia, "Times New Roman", serif',
  ios: 'Georgia',
  default: 'serif',
});

export interface SectionStaffProps {
  /** 받는 중이면 null(오선과 음자리표만 그려 자리를 잡는다) */
  model: StaffModel | null;
  sectors: readonly ComparisonSector[];
  /** 악장 id → 빠르기말·조·박자 */
  notation: ReadonlyMap<number, MovementNotation & { tempo: string | null }>;
  pieceTonality: Tonality | null | undefined;
  activeSectorId?: number;
  variant: 'wide' | 'narrow';
  /** 칸 아래 이름: 모두, 고른 칸만, 안 적음 */
  labels: 'all' | 'selected' | 'none';
  countOf: (sector: ComparisonSector) => number;
  /** 칸에 마우스를 올렸을 때·스크린리더가 읽는 글: 「빠르기말 · 조 · 박자 · 연주 N」 */
  infoOf: (sector: ComparisonSector) => string;
  onSelect: (sectorId: number) => void;
  /**
   * 전곡 모드: 악장 칸 시간 축의 빈 곳(구간 범위 밖)을 누르면 그 악장 안 비율 지점부터 튼다.
   * 없으면 시간 축을 눌러도 그 악장 구간을 고른다
   */
  onSeek?: (partId: number, fraction: number) => void;
}

/**
 * 구간은 오선 위에 앉힌다 (설계 문서 4.7.5).
 * 머리는 음자리표·조표·박자표, 악장이 바뀌는 자리는 겹세로줄 뒤에 새 조표·박자표, 위에 빠르기말.
 * 선은 이 컴포넌트의 View 한 곳에서만 긋고(부록 D-15) SVG 에는 글리프만 둔다.
 * 칠하는 면은 1번선과 5번선 사이, 모서리 없이(D-14). 칸을 누르면 그 구간을 고른다.
 * 전곡 모드의 악장 칸은 [조표·박자표 자리][시간 축 자리]이고, 구간은 시간 축 위 범위로, 듣는 중인 악장은
 * 재생 머리로 보인다. 조표·박자표 밑에는 아무것도 칠하지 않는다
 */
export function SectionStaff({
  model,
  sectors,
  notation,
  pieceTonality,
  activeSectorId,
  variant,
  labels,
  countOf,
  infoOf,
  onSelect,
  onSeek,
}: SectionStaffProps) {
  useLocale();
  const gap = LINE_GAP[variant];
  const staffHeight = gap * 4;
  const top = TEMPO_HEIGHT[variant];
  const [width, setWidth] = React.useState(0);
  const [hovered, setHovered] = React.useState<string | null>(null);
  const byId = new Map(sectors.map((sector) => [sector.id, sector]));
  const whole = sectors.find(
    (sector) => sector.id === activeSectorId && sector.sectorType === 'WHOLE_WORK'
  );

  const movements = model?.movements ?? [];
  const signatures = staffSignatures(
    movements.map(
      ({ notationPartId }) => notation.get(notationPartId) ?? { tonality: null, meter: null }
    ),
    pieceTonality
  );
  // 좁은 화면은 박자표를 뺀다
  const withMeter = variant === 'wide';
  const head = staffHead(signatures.head.key, withMeter ? signatures.head.meter : null, gap);
  const region = Math.max(0, width - head.width - RIGHT_PAD);
  const xOf = (percent: number) => head.width + (percent / 100) * region;
  const widthOf = (percent: number) => (percent / 100) * region;

  // 악장이 바뀌는 자리: 겹세로줄 뒤 조·박자. 칸에 안 들어가면 박자, 그다음 조 순서로 뺀다
  const changes = movements.slice(1).map((movement, offset) => {
    const from = signatures.movements[offset];
    const to = signatures.movements[offset + 1];
    const room = widthOf(movement.widthPercent) - 4;
    const fit = (meter: boolean): GlyphRun =>
      movementChange(
        { key: from.key, meter: meter ? from.meter : null },
        { key: to.key, meter: meter ? to.meter : null },
        gap
      );
    let run = fit(withMeter);
    if (run.width > room) run = fit(false);
    if (run.width > room) run = { glyphs: [], width: 0 };
    // 오선 위로 올라오는 건 조표(♭·♯·♮)뿐이고 박자표 숫자는 오선 안에 있어서, 빠르기말은 조표 뒤부터 쓴다
    const keyWidth = run.width > 0 ? fit(false).width : 0;
    return { movement, x: xOf(movement.leftPercent), run, keyWidth };
  });
  // 칠하지 않는 자리: 겹세로줄부터 조표·박자표 뒤까지
  const glyphSpans =
    width > 0
      ? changes.map(({ x, run }) => ({
          left: x - 3,
          right: x + 1 + (run.width > 0 ? run.width + 2 : 0),
        }))
      : [];
  // 악장 칸의 시간 축 자리(조표·박자표 뒤 남는 폭). 칸 시작이 그 악장 0초다
  const timelines = movements.map((movement) => {
    const change = changes.find((item) => item.movement === movement);
    const cell = { left: xOf(movement.leftPercent), width: widthOf(movement.widthPercent) };
    const inset = change ? (change.run.width > 0 ? change.run.width + 3 : 1) : 0;
    return {
      movement,
      cell,
      inset,
      left: cell.left + inset,
      width: Math.max(0, cell.width - inset),
    };
  });

  // 폭을 알기 전에는 칸을 그리지 않는다(머리 뒤에 조각으로 겹친다)
  const blocks = (width > 0 ? (model?.blocks ?? []) : []).map((block) => ({
    ...block,
    left: xOf(block.leftPercent),
    width: Math.max(widthOf(block.widthPercent), 3),
  }));
  const selectedBlock = blocks.find((block) => block.key === model?.selectedKey);
  const selectedPartId = selectedBlock?.partId ?? null;

  // 빠르기말: 넓은 화면은 악장마다 칸 폭만큼, 좁은 화면은 고른 악장만
  const tempos = movements.flatMap((movement, index) => {
    // 같은 최상위 악장 안에서 하위 악장으로 갈린 구역은 빠르기말을 첫 구역에만 적는다
    if (index > 0 && movements[index - 1].partId === movement.partId) return [];
    const tempo = notation.get(movement.partId)?.tempo;
    if (!tempo || width === 0) return [];
    // 조 바뀜 글리프가 오선 위로 올라오므로 빠르기말은 그 뒤에서 시작한다
    const glyphs = changes.find((change) => change.movement === movement)?.keyWidth ?? 0;
    const left = xOf(movement.leftPercent) + 3 + glyphs;
    const room = widthOf(movement.widthPercent) - 6 - glyphs;
    if (variant === 'wide')
      return room >= 24 ? [{ tempo, edge: left, alignEnd: false, maxWidth: room }] : [];
    if (movement.partId !== selectedPartId || whole) return [];
    const [slot] = labelSlots(
      [{ key: 'tempo', left, width: Math.max(room, 0), selected: true }],
      width,
      { selectedMin: 150 }
    );
    if (!slot) return [];
    // 옆 악장 칸으로 넘어가도 그 칸의 조 바뀜 글리프(오선 위로 올라온다) 앞에서 끊는다
    const next = changes.find(
      (change) => change.run.width > 0 && change.x > left && change.x < left + slot.maxWidth
    );
    return [
      { tempo, ...slot, maxWidth: next && !slot.alignEnd ? next.x - 4 - left : slot.maxWidth },
    ];
  });

  const labelled =
    width === 0 || labels === 'none'
      ? []
      : labelSlots(
          (labels === 'all' ? blocks : blocks.filter((block) => block === selectedBlock)).map(
            (block) => ({
              key: block.key,
              left: block.left,
              width: block.width,
              selected: block === selectedBlock && !whole,
            })
          ),
          width,
          // 칸이 하나면 뒤 칸 이름 자리를 남길 필요가 없다
          blocks.length === 1 ? { cap: width } : undefined
        );

  // 구간이 하나면 고를 게 없으니 진행 막대처럼 진하게 칠하지 않고 안 고른 띠 색으로 둔다
  const lone = sectors.length === 1;
  const bands = width > 0 ? (model?.bands ?? []) : [];
  const fill = (key: string): string | null => {
    const hover = hovered === key;
    if (model?.kind === 'movements') {
      // 악장 칸은 칠하지 않는다(구간은 시간 축 위 범위로 보인다). 고른 구간이 이 원본에 없으면
      // 범위를 못 그리니 그 칸 시간 축을 옅게 칠해 어느 악장인지 남긴다
      if (whole) return null;
      if (key === model.selectedKey && !bands.some((band) => band.sectorId === activeSectorId))
        return 'bg-primary/30';
      return hover ? 'bg-foreground-subtle/15' : null;
    }
    if (lone) return 'bg-foreground-subtle/30';
    if (!whole && key === model?.activeKey) return 'bg-primary/80';
    if (whole) return hover ? 'bg-black/40' : 'bg-black/25';
    return hover ? 'bg-foreground-subtle/50' : 'bg-foreground-subtle/30';
  };
  const hitTop = top - (HIT_HEIGHT - staffHeight) / 2;
  const fillTop = (HIT_HEIGHT - staffHeight) / 2 + 1;
  const wholeFill =
    whole && width > 0 ? (
      <Pressable
        onPress={() => onSelect(whole.id)}
        accessibilityRole="button"
        accessibilityState={{ selected: true }}
        accessibilityLabel={whole.sectorName}
        className="absolute"
        style={{ left: head.width, width: region, top: top + 1, height: staffHeight - 1 }}>
        {paintSpans(head.width, head.width + region, glyphSpans).map((piece) => (
          <View
            key={piece.left}
            pointerEvents="none"
            className="absolute bottom-0 top-0 bg-primary/80"
            style={{ left: piece.left - head.width, width: piece.width }}
          />
        ))}
      </Pressable>
    ) : null;
  // 시간 축 위 x(px)가 든 악장 시간 축. 경계는 앞 칸에 붙인다
  const timelineAt = (x: number) =>
    timelines.find((item) => item.width > 0 && x >= item.left && x <= item.left + item.width);
  const seekable = model?.kind === 'movements' && onSeek !== undefined;
  const seekAt = (x: number): boolean => {
    const timeline = seekable ? timelineAt(x) : undefined;
    if (!timeline || !onSeek) return false;
    onSeek(
      timeline.movement.partId,
      Math.min(1, Math.max(0, (x - timeline.left) / timeline.width))
    );
    return true;
  };
  // 구간 범위 자리(px). 재생 머리가 금색 위에 오면 흰색으로 바꾼다
  const rangeRects = bands.map((band) => {
    const timeline = timelines.find(
      ({ movement }) =>
        band.leftPercent >= movement.leftPercent &&
        band.leftPercent < movement.leftPercent + movement.widthPercent
    );
    const rect = insetSpan(
      { left: xOf(band.leftPercent), width: widthOf(band.widthPercent) },
      timeline?.cell ?? { left: 0, width: 0 },
      timeline?.inset ?? 0
    );
    return { band, left: rect.left, width: Math.max(rect.width, 3) };
  });
  const gold = whole
    ? timelines.map(({ left, width: room }) => ({ left, width: room }))
    : lone
      ? []
      : rangeRects.filter(({ band }) => band.sectorId === activeSectorId);
  const playheadProps =
    model?.kind === 'movements' && width > 0
      ? {
          gold,
          sectorIds: sectors.map((sector) => sector.id),
          timelines: timelines.map(({ movement, left, width: room }) => ({
            partId: movement.partId,
            left,
            width: room,
          })),
          top: top + 1,
          height: staffHeight - 1,
        }
      : null;

  return (
    <View
      accessibilityLabel={t('곡 안에서 구간 위치')}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ height: top + staffHeight + 1 + (labels === 'none' ? 6 : LABEL_ROW) }}>
      {model?.kind === 'excerpts' ? wholeFill : null}
      {blocks.map((block) => {
        const sector = byId.get(block.sectorId);
        if (!sector) return null;
        const info = infoOf(sector);
        const tint = fill(block.key);
        return (
          // 좁은 화면은 아래 이름·정보 줄이 같은 말을 하고, 터치에서는 누른 뒤 툴팁이 남아 끈다
          <Tooltip key={block.key} disabled={variant === 'narrow'}>
            <TooltipTrigger
              render={
                <Pressable
                  onPress={(event) => {
                    // 시간 축 빈 곳은 그 자리부터 듣기, 조표·박자표 자리나 키보드로 누르면 구간 고르기
                    const x = block.left + pressX(event);
                    if (Number.isFinite(x) && x >= block.left && seekAt(x)) return;
                    onSelect(block.sectorId);
                  }}
                  onHoverIn={() => setHovered(block.key)}
                  onHoverOut={() => setHovered((key) => (key === block.key ? null : key))}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !whole && block.key === model?.selectedKey }}
                  accessibilityLabel={info ? `${sector.sectorName}, ${info}` : sector.sectorName}
                  className="absolute"
                  style={{ left: block.left, width: block.width, top: hitTop, height: HIT_HEIGHT }}
                />
              }>
              {tint
                ? paintSpans(block.left, block.left + block.width, glyphSpans).map((piece) => (
                    <View
                      key={piece.left}
                      pointerEvents="none"
                      className={cn('absolute', tint)}
                      style={{
                        left: piece.left - block.left,
                        width: piece.width,
                        top: fillTop,
                        height: staffHeight - 1,
                      }}
                    />
                  ))
                : null}
            </TooltipTrigger>
            {info ? (
              // 칸 위 빠르기말 줄을 덮지 않게 그 위로 띄운다
              <TooltipContent side="top" sideOffset={Math.max(hitTop, 0) + 4}>
                {info}
              </TooltipContent>
            ) : null}
          </Tooltip>
        );
      })}
      {/* 구간이 없는 악장 칸도 시간 축을 누르면 그 자리부터 듣는다 */}
      {seekable
        ? timelines
            .filter(
              ({ movement, width: room }) =>
                room > 0 && !blocks.some((block) => block.partId === movement.partId)
            )
            .map(({ movement, left, width: room }) => (
              <Pressable
                key={`seek-${movement.notationPartId}`}
                onPress={(event) => {
                  seekAt(left + pressX(event));
                }}
                accessibilityRole="button"
                accessibilityLabel={
                  notation.get(movement.partId)?.tempo ?? t('곡 안에서 구간 위치')
                }
                className="absolute"
                style={{ left, width: room, top: hitTop, height: HIT_HEIGHT }}
              />
            ))
        : null}
      {model?.kind === 'movements' ? wholeFill : null}
      {playheadProps ? <StaffPlayheadMark {...playheadProps} part="passed" /> : null}
      {/* 구간 범위: 악장 칸 시간 축 위. 고른 구간은 금색, 나머지는 옅게. 누르면 그 구간을 고른다 */}
      {rangeRects.map((rect) => {
        const { band } = rect;
        const sector = byId.get(band.sectorId);
        const selected = band.sectorId === activeSectorId;
        const range = t('비교 구간 {from}–{to}', {
          from: clipClock(band.startMs),
          to: clipClock(band.endMs),
        });
        const label = sector ? `${sector.sectorName} · ${range}` : range;
        return (
          <Tooltip key={band.sectorId} disabled={variant === 'narrow'}>
            <TooltipTrigger
              render={
                <Pressable
                  onPress={() => onSelect(band.sectorId)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={label}
                  className={cn(
                    'absolute',
                    whole
                      ? 'bg-black/25 web:hover:bg-black/40'
                      : selected && !lone
                        ? 'bg-primary/80'
                        : 'native:active:bg-foreground-subtle/50 bg-foreground-subtle/30 web:hover:bg-foreground-subtle/50'
                  )}
                  style={{
                    left: rect.left,
                    width: rect.width,
                    top: top + 1,
                    height: staffHeight - 1,
                  }}
                />
              }
            />
            {/* 칸 위 빠르기말 줄을 덮지 않게 그 위로 띄운다 */}
            <TooltipContent side="top" sideOffset={top + 5}>
              {label}
            </TooltipContent>
          </Tooltip>
        );
      })}
      {playheadProps ? <StaffPlayheadMark {...playheadProps} part="head" /> : null}

      {/* 선: 다섯 줄, 왼쪽 세로줄, 악장 사이 겹세로줄, 끝세로줄 */}
      {Array.from({ length: 5 }, (_, line) => (
        <View
          key={line}
          pointerEvents="none"
          className="absolute left-0 right-0 h-px bg-foreground-faint"
          style={{ top: top + line * gap }}
        />
      ))}
      <View
        pointerEvents="none"
        className="absolute left-0 w-px bg-foreground-faint"
        style={{ top, height: staffHeight + 1 }}
      />
      {width > 0
        ? changes.map(({ movement, x }) => (
            <React.Fragment key={movement.notationPartId}>
              <View
                pointerEvents="none"
                className="absolute w-px bg-foreground-muted"
                style={{ left: x - 3, top, height: staffHeight + 1 }}
              />
              <View
                pointerEvents="none"
                className="absolute w-px bg-foreground-muted"
                style={{ left: x, top, height: staffHeight + 1 }}
              />
            </React.Fragment>
          ))
        : null}
      <View
        pointerEvents="none"
        className="absolute right-[6px] w-px bg-foreground-muted"
        style={{ top, height: staffHeight + 1 }}
      />
      <View
        pointerEvents="none"
        className="absolute right-0 w-[3px] bg-foreground-muted"
        style={{ top, height: staffHeight + 1 }}
      />

      {/* 글리프: 머리와 악장이 바뀌는 자리 */}
      <NotationGlyphRun
        pointerEvents="none"
        glyphs={head.glyphs}
        width={head.width}
        lineSpacing={gap}
        className="absolute left-0 text-foreground-muted"
        style={{ top: top - gap * 2 }}
      />
      {width > 0
        ? changes.map(({ movement, x, run }) =>
            run.glyphs.length > 0 ? (
              <NotationGlyphRun
                key={movement.notationPartId}
                pointerEvents="none"
                glyphs={run.glyphs}
                width={run.width}
                lineSpacing={gap}
                className="absolute text-foreground-muted"
                style={{ left: x + 1, top: top - gap * 2 }}
              />
            ) : null
          )
        : null}

      {tempos.map(({ tempo, edge, alignEnd, maxWidth }) => (
        <Text
          key={`${tempo}-${edge}`}
          pointerEvents="none"
          numberOfLines={1}
          className={cn(
            'absolute text-[12px] italic text-foreground-muted',
            alignEnd && 'text-right'
          )}
          style={{
            ...(alignEnd ? { right: edge } : { left: edge }),
            top: 0,
            maxWidth,
            fontFamily: SERIF,
            lineHeight: 15,
          }}>
          {tempo}
        </Text>
      ))}

      {labelled.map((slot) => {
        const block = blocks.find((item) => item.key === slot.key);
        const sector = block ? byId.get(block.sectorId) : undefined;
        if (!block || !sector) return null;
        const active = block === selectedBlock && !whole;
        return (
          <View
            key={slot.key}
            pointerEvents="none"
            className={cn('absolute flex-row items-center gap-1.5', alignEndClass(slot.alignEnd))}
            style={{
              ...(slot.alignEnd ? { right: slot.edge } : { left: slot.edge }),
              top: top + staffHeight + LABEL_GAP,
              maxWidth: slot.maxWidth,
            }}>
            <Text
              numberOfLines={1}
              className={cn(
                'shrink text-micro',
                active ? 'text-primary' : 'text-foreground-subtle'
              )}>
              {sector.sectorName}
            </Text>
            <Text className="text-micro tabular-nums text-foreground-faint">{countOf(sector)}</Text>
            <SectorTypeBadge sector={sector} />
          </View>
        );
      })}
    </View>
  );
}

/**
 * 누른 자리의 칸 안 x(px). 앱은 locationX, 웹은 Pressable 이 DOM 클릭 이벤트를 그대로 넘겨 offsetX 다
 * (칸 안 칠한 면은 pointerEvents none 이라 대상이 칸 자신이다). 키보드로 누르면 둘 다 없어 NaN
 */
function pressX(event: GestureResponderEvent): number {
  const native = event.nativeEvent as GestureResponderEvent['nativeEvent'] & { offsetX?: number };
  if (Platform.OS === 'web') return native.offsetX ?? Number.NaN;
  return native.locationX;
}

function alignEndClass(alignEnd: boolean): string | false {
  return alignEnd && 'justify-end';
}

/**
 * 듣는 중인 악장의 시간 축 위 지금 위치. 지나온 만큼 옅게 칠하고(passed, 구간 범위 아래) 재생 머리 세로선을
 * 긋는다(head, 맨 위). 재생 위치마다 다시 그려지니 오선 전체가 아니라 이 조각만 구독한다
 */
function StaffPlayheadMark({
  gold,
  sectorIds,
  timelines,
  top,
  height,
  part,
}: {
  /** 금색으로 칠한 자리(px). 재생 머리가 이 위에 오면 흰색으로 긋는다 */
  gold: readonly { left: number; width: number }[];
  sectorIds: readonly number[];
  timelines: readonly { partId: number; left: number; width: number }[];
  top: number;
  height: number;
  part: 'passed' | 'head';
}) {
  const playhead = useStaffPlayhead(sectorIds);
  const timeline = playhead ? timelines.find((item) => item.partId === playhead.partId) : undefined;
  if (!playhead || !timeline || timeline.width <= 0) return null;
  const x = timeline.left + playhead.fraction * timeline.width;
  if (part === 'passed')
    return (
      <View
        pointerEvents="none"
        className="absolute bg-foreground-subtle/20"
        style={{ left: timeline.left, width: x - timeline.left, top, height }}
      />
    );
  const onGold = gold.some((rect) => x >= rect.left && x <= rect.left + rect.width);
  return (
    <View
      pointerEvents="none"
      className={cn('absolute w-[2px]', onGold ? 'bg-white' : 'bg-primary')}
      style={{ left: x - 1, top: top - 4, height: height + 8 }}
    />
  );
}
