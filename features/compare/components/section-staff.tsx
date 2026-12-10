import { NotationGlyphRun } from '@/features/compare/components/notation-glyph';
import { SectorTypeBadge } from '@/features/compare/components/sector-guide';
import { insetSpan, labelSlots, type StaffModel } from '@/features/compare/lib/staff-layout';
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
import { Platform, Pressable, View } from 'react-native';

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
}

/**
 * 구간은 오선 위에 앉힌다 (설계 문서 4.7.5).
 * 머리는 음자리표·조표·박자표, 악장이 바뀌는 자리는 겹세로줄 뒤에 새 조표·박자표, 위에 빠르기말.
 * 선은 이 컴포넌트의 View 한 곳에서만 긋고(부록 D-15) SVG 에는 글리프만 둔다.
 * 칠하는 면은 1번선과 5번선 사이, 모서리 없이(D-14). 칸을 누르면 그 구간을 고른다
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
  const fill = (key: string) => {
    if (lone) return 'bg-foreground-subtle/30';
    if (!whole && key === model?.activeKey) return 'bg-primary/80';
    const hover = hovered === key;
    if (model?.kind === 'movements')
      return hover ? 'bg-foreground-subtle/30' : 'bg-foreground-subtle/15';
    if (whole) return hover ? 'bg-black/40' : 'bg-black/25';
    return hover ? 'bg-foreground-subtle/50' : 'bg-foreground-subtle/30';
  };
  const hitTop = top - (HIT_HEIGHT - staffHeight) / 2;
  const fillTop = (HIT_HEIGHT - staffHeight) / 2 + 1;
  const wholeFill = whole ? (
    <Pressable
      onPress={() => onSelect(whole.id)}
      accessibilityRole="button"
      accessibilityState={{ selected: true }}
      accessibilityLabel={whole.sectorName}
      className="absolute bg-primary/80"
      style={{ left: head.width, width: region, top: top + 1, height: staffHeight - 1 }}
    />
  ) : null;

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
        return (
          // 좁은 화면은 아래 이름·정보 줄이 같은 말을 하고, 터치에서는 누른 뒤 툴팁이 남아 끈다
          <Tooltip key={block.key} disabled={variant === 'narrow'}>
            <TooltipTrigger
              render={
                <Pressable
                  onPress={() => onSelect(block.sectorId)}
                  onHoverIn={() => setHovered(block.key)}
                  onHoverOut={() => setHovered((key) => (key === block.key ? null : key))}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !whole && block.key === model?.selectedKey }}
                  accessibilityLabel={info ? `${sector.sectorName}, ${info}` : sector.sectorName}
                  className="absolute"
                  style={{ left: block.left, width: block.width, top: hitTop, height: HIT_HEIGHT }}
                />
              }>
              <View
                pointerEvents="none"
                className={cn('absolute left-0 right-0', fill(block.key))}
                style={{ top: fillTop, height: staffHeight - 1 }}
              />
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
      {model?.kind === 'movements' ? wholeFill : null}
      {/* 구간 띠: 악장 칸 안에 옅게. 고른 칸 안에서는 밝게 비친다 */}
      {(width > 0 ? (model?.bands ?? []) : []).map((band) => {
        const sector = byId.get(band.sectorId);
        const active = blocks.find((block) => block.key === model?.activeKey);
        const inActive =
          whole !== undefined ||
          (active !== undefined &&
            band.leftPercent >= active.leftPercent &&
            band.leftPercent < active.leftPercent + active.widthPercent);
        const selected = band.sectorId === activeSectorId;
        // 겹세로줄 뒤 조표·박자표 글리프 밑에 깔리지 않게, 그 칸의 글리프 뒤 남는 폭에 놓는다
        const movement = movements.find(
          (item) =>
            band.leftPercent >= item.leftPercent &&
            band.leftPercent < item.leftPercent + item.widthPercent
        );
        const change = movement ? changes.find((item) => item.movement === movement) : undefined;
        const rect = insetSpan(
          { left: xOf(band.leftPercent), width: Math.max(widthOf(band.widthPercent), 3) },
          movement
            ? { left: xOf(movement.leftPercent), width: widthOf(movement.widthPercent) }
            : { left: 0, width: 0 },
          change && change.run.width > 0 ? change.run.width + 3 : 0
        );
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
                    inActive
                      ? selected
                        ? 'bg-white/35'
                        : 'bg-white/20 web:hover:bg-white/35'
                      : 'native:active:bg-foreground-subtle/50 bg-foreground-subtle/30 web:hover:bg-foreground-subtle/50'
                  )}
                  style={{
                    left: rect.left,
                    width: Math.max(rect.width, 3),
                    top: top + gap * 3 + 1,
                    height: gap - 1,
                  }}
                />
              }
            />
            <TooltipContent side="top" sideOffset={top + gap * 3 + 5}>
              {label}
            </TooltipContent>
          </Tooltip>
        );
      })}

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

function alignEndClass(alignEnd: boolean): string | false {
  return alignEnd && 'justify-end';
}
