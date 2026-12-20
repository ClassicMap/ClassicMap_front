import { EntityThumb } from '@/components/shared/entity-thumb';
import { Text } from '@/components/ui/text';
import { LifeBarFill } from '@/features/timeline/components/life-bar-fill';
import type { CenturyWindow, LifeAtYear } from '@/features/timeline/lib/century-window';
import { getEraForeground } from '@/lib/design/era-palette';
import type { ColorScheme } from '@/lib/design/tokens';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Composer } from '@/types/models';
import * as React from 'react';
import { Pressable, View } from 'react-native';

/** 넓은 화면 한 줄 높이 */
export const WIDE_ROW_HEIGHT = 48;
/** 그해 살아 있지 않은 작곡가의 불투명도 */
const DIM_OPACITY = 0.32;
const FALLBACK_ERA_COLOR = '#AAA49D';

export function lifeSpanLabel(composer: Composer): string {
  return `${composer.birthYear}–${composer.deathYear ?? ''}`;
}

export function ageLabel(life: LifeAtYear): string {
  return life.died ? t('{age}세 · 사망', { age: life.age }) : t('{age}세', { age: life.age });
}

/** 생애 막대가 창 안에서 차지하는 px. 창 밖으로 이어지는 쪽은 잘라 내고 표시해 둔다 */
function barSpan(composer: Composer, window: CenturyWindow, width: number, currentYear: number) {
  const ppy = width / (window.to - window.from);
  const end = composer.deathYear ?? currentYear;
  const left = Math.max(0, (composer.birthYear - window.from) * ppy);
  const right = Math.min(width, (end - window.from) * ppy);
  return { left, width: Math.max(0, right - left), clippedEnd: end > window.to };
}

interface RowProps {
  composer: Composer;
  window: CenturyWindow;
  width: number;
  currentYear: number;
  alive: boolean;
  scheme: ColorScheme;
  onOpen: (id: number) => void;
}

/**
 * 넓은 화면 한 줄: 생애 막대 안에 얼굴·이름·생몰년. 대표(S) 작곡가는 막대가 조금 굵다.
 * 고른 해의 세로선과 나이 배지는 줄마다 그리지 않고 위에 한 겹으로 얹는다(끌 때 줄을 다시 그리지 않게).
 */
function WideLifeRowBase({
  composer,
  window,
  width,
  currentYear,
  alive,
  scheme,
  onOpen,
}: RowProps) {
  useLocale();
  const major = composer.tier === 'S';
  const size = major ? 38 : 32;
  const bar = barSpan(composer, window, width, currentYear);
  const color = getEraForeground(composer.period, scheme) ?? FALLBACK_ERA_COLOR;
  return (
    <View style={{ height: WIDE_ROW_HEIGHT, opacity: alive ? 1 : DIM_OPACITY }}>
      {/* 막대가 이름보다 짧으면 이름·생몰년은 막대 밖으로 이어 쓴다. 화면 오른쪽 끝에서는 줄인다 */}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${composer.name} ${lifeSpanLabel(composer)}`}
        onPress={() => onOpen(composer.id)}
        className="absolute flex-row items-center gap-2.5 overflow-hidden pr-3 web:hover:opacity-90"
        style={{
          left: bar.left,
          minWidth: Math.max(bar.width, size),
          maxWidth: width - bar.left,
          top: major ? 2 : 5,
          height: size,
        }}>
        <View
          pointerEvents="none"
          className="absolute bottom-0 left-0 top-0 overflow-hidden rounded-full"
          style={{ width: Math.max(bar.width, size) }}>
          <LifeBarFill
            color={color}
            fromOpacity={0.34}
            toOpacity={0.1}
            fadeEnd={bar.clippedEnd ? 50 : 0}
            width={bar.width}
          />
        </View>
        <EntityThumb name={composer.name} image={composer.avatarUrl} shape="circle" size={size} />
        <Text
          numberOfLines={1}
          className={cn(
            'shrink-0 text-foreground',
            major ? 'text-body font-bold' : 'text-[13.5px] font-semibold leading-5'
          )}>
          {composer.name}
        </Text>
        <Text
          numberOfLines={1}
          className="min-w-0 shrink text-caption tabular-nums text-foreground-muted">
          {lifeSpanLabel(composer)}
        </Text>
      </Pressable>
    </View>
  );
}

export const WideLifeRow = React.memo(WideLifeRowBase);

interface PhoneRowProps extends Omit<RowProps, 'alive'> {
  life: LifeAtYear;
}

/** 좁은 화면 한 줄: 위에 얼굴·이름·생몰년·나이, 아래에 얇은 생애 막대와 고른 해 표시. 해가 바뀌면 표시가 옮겨 가므로 줄마다 다시 그린다 */
export function PhoneLifeRow({
  composer,
  window,
  width,
  currentYear,
  life,
  scheme,
  onOpen,
  markerX,
}: PhoneRowProps & { markerX: number }) {
  useLocale();
  const bar = barSpan(composer, window, width, currentYear);
  const color = getEraForeground(composer.period, scheme) ?? FALLBACK_ERA_COLOR;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${composer.name} ${lifeSpanLabel(composer)}${life.alive ? `, ${ageLabel(life)}` : ''}`}
      onPress={() => onOpen(composer.id)}
      className="gap-[7px] py-[9px]"
      style={{ opacity: life.alive ? 1 : DIM_OPACITY }}>
      <View className="min-w-0 flex-row items-center gap-2.5">
        <EntityThumb name={composer.name} image={composer.avatarUrl} shape="circle" size={32} />
        <View className="min-w-0 flex-1 flex-row items-baseline gap-1.5 overflow-hidden">
          <Text numberOfLines={1} className="shrink-0 text-body font-bold text-foreground">
            {composer.name}
          </Text>
          <Text
            numberOfLines={1}
            className="shrink text-caption tabular-nums text-foreground-muted">
            {lifeSpanLabel(composer)}
          </Text>
        </View>
        {life.alive ? <AgeBadge label={ageLabel(life)} /> : null}
      </View>
      <View className="h-1.5 rounded-full bg-surface-2">
        <View
          className="absolute bottom-0 top-0 overflow-hidden rounded-full"
          style={{ left: bar.left, width: bar.width }}>
          <LifeBarFill
            color={color}
            fromOpacity={0.9}
            toOpacity={0.45}
            fadeEnd={bar.clippedEnd ? 20 : 0}
            width={bar.width}
          />
        </View>
        <View
          className="absolute -top-1 h-3.5 w-0.5 rounded-sm bg-foreground"
          style={{ left: markerX - 1 }}
        />
      </View>
    </Pressable>
  );
}

export function AgeBadge({ label }: { label: string }) {
  return (
    <View className="shrink-0 rounded-full bg-foreground px-2 py-px">
      <Text className="text-[12.5px] font-bold tabular-nums leading-5 text-background">
        {label}
      </Text>
    </View>
  );
}
