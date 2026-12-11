import { Text } from '@/components/ui/text';
import { RepeatHint } from '@/features/compare/components/repeat-marks';
import { sharedFloorDb } from '@/features/compare/components/loudness-curve';
import { type CurveAxis, sampleCurve, sourceMsAt } from '@/features/compare/lib/aligned-curve';
import { clipClock } from '@/lib/data/comparison';
import { THEME, withAlpha } from '@/lib/design/tokens';
import { t, useLocale } from '@/lib/i18n';
import type { AlignedWindow } from '@/lib/player/media-alignment';
import type { LoudnessProfile, MediaAlignmentSet, MediaLoudness, MediaRange } from '@/types/models';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { type LayoutChangeEvent, Platform, Pressable, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

type Side = 'a' | 'b';

/** 확대·축소에 걸리는 시간(ms) */
const ZOOM_MS = 300;
/** 한 곡선의 점 수. 확대 중에도 이만큼 다시 뽑는다 */
const SAMPLES = 220;

export interface MovementOverlaySide {
  loudness: MediaLoudness;
  window: AlignedWindow;
}

/** 확대 정도(0 전체 ~ 1 확대). 바뀌면 ease-out 으로 옮겨 간다. 줄이기 동작 설정이면 바로 */
function useZoomProgress(zoomed: boolean): number {
  const reduce = useReducedMotion();
  const [value, setValue] = React.useState(zoomed ? 1 : 0);
  const valueRef = React.useRef(value);
  React.useEffect(() => {
    const target = zoomed ? 1 : 0;
    if (reduce || valueRef.current === target) {
      valueRef.current = target;
      setValue(target);
      return;
    }
    const from = valueRef.current;
    const started = Date.now();
    let frame = 0;
    const step = () => {
      const progress = Math.min(1, (Date.now() - started) / ZOOM_MS);
      const eased = 1 - (1 - progress) ** 3;
      const next = from + (target - from) * eased;
      valueRef.current = next;
      setValue(next);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [zoomed, reduce]);
  return value;
}

/**
 * 재생 중 듣는 쪽 위치를 부드럽게 옮긴다. 위치는 초당 4번쯤만 오므로 마지막 값에서 흐른 시간만큼(`ratePerMs`) 앞으로 그린다.
 * 0.5초 넘게 앞서 나가지 않는다
 */
function useGlideAxis(
  position: number | undefined,
  playing: boolean,
  ratePerMs: number,
  limit: number
): number | undefined {
  const [shown, setShown] = React.useState(position);
  const anchor = React.useRef({ position, at: 0 });
  const known = position !== undefined;
  React.useEffect(() => {
    anchor.current = { position, at: Date.now() };
    setShown(position);
  }, [position]);
  React.useEffect(() => {
    if (Platform.OS !== 'web' || !playing || !known) return;
    let frame = 0;
    const tick = () => {
      const { position: base, at } = anchor.current;
      if (base !== undefined)
        setShown(Math.min(limit, base + Math.min(500, Date.now() - at) * ratePerMs));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, known, ratePerMs, limit]);
  return shown;
}

const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;

/** 뽑은 점들의 가장 센 값 */
function peakOf(samples: readonly (number | null)[]): number {
  let peak = -Infinity;
  for (const value of samples) if (value !== null && value > peak) peak = value;
  return Number.isFinite(peak) ? peak : 0;
}

/** 눈금 바닥을 잴 때만 쓰는 곡선 꼴 */
function asProfile(samples: readonly (number | null)[], peak: number): LoudnessProfile {
  return {
    stepMs: 1,
    curveRelDb: samples.filter((value): value is number => value !== null).map((v) => v - peak),
    startRelDb: 0,
    peakMs: 0,
    peakRatio: 0,
    rangeDb: 0,
  };
}

/**
 * 전곡 1:1 의 음량 곡선. 두 연주의 악장 전체 곡선을 정렬 지도 축(같은 마디끼리)에 겹친다.
 * 반복을 접은 연주가 상대 반복에 맞춰 같은 곡선을 다시 내는 곳은 옅은 파랑, 고른 구간(하이라이트)은 옅은 금색으로
 * 칠한다. 금색을 누르면 축이 그 구간으로 부드럽게 확대된다(`zoomed`). 재생 위치 점은 두 보기 모두에 찍는다
 */
export function MovementOverlay({
  set,
  axis,
  sides,
  active,
  playing,
  positions,
  band,
  replayed,
  peaks,
  clockOf,
  zoomed,
  onZoom,
  height = 132,
}: {
  set: MediaAlignmentSet | null | undefined;
  axis: CurveAxis;
  sides: Record<Side, MovementOverlaySide>;
  active: Side;
  playing: boolean;
  /** 두 연주의 축 위 재생 위치 */
  positions: { a?: number; b?: number };
  /** 듣는 쪽의 고른 구간(축 위) */
  band: MediaRange;
  /** 같은 곡선을 다시 내는 축 위 범위(반복을 접은 쪽) */
  replayed: (MediaRange & { hint: string })[];
  /** 「잰 값」 표의 가장 센 곳(축 위). 전체 보기는 악장, 확대는 고른 구간 기준 */
  peaks: Record<Side, { full: number | null; band: number | null }>;
  /** 축 위 자리의 듣는 쪽 재생바 시각(ms). 반복을 접은 쪽은 늘인 바 시각이다 */
  clockOf?: (x: number) => number;
  zoomed: boolean;
  onZoom: (zoomed: boolean) => void;
  height?: number;
}) {
  useLocale();
  const [width, setWidth] = React.useState(0);
  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    setWidth((previous) => (previous === next ? previous : next));
  };
  const { colorScheme } = useColorScheme();
  const scheme = colorScheme === 'dark' ? 'dark' : 'light';
  const theme = THEME[scheme];
  const stroke: Record<Side, string> = { a: theme.primary, b: theme.info };
  const clipBase = `movement-${React.useId().replace(/:/g, '')}`;
  const zoom = useZoomProgress(zoomed);

  // 두 보기 끝의 맞춤(가장 센 곳 0dB)과 눈금 바닥. 확대하는 동안 둘 사이를 잇는다
  const ends = React.useMemo(() => {
    const ofDomain = (domain: MediaRange) => {
      const peaks = {} as Record<Side, number>;
      const profiles: LoudnessProfile[] = [];
      (['a', 'b'] as const).forEach((key) => {
        const samples = sampleCurve(
          sides[key].loudness,
          set,
          axis,
          sides[key].window,
          domain,
          SAMPLES
        );
        peaks[key] = peakOf(samples);
        profiles.push(asProfile(samples, peaks[key]));
      });
      return { peaks, floor: sharedFloorDb(profiles) };
    };
    return { full: ofDomain(axis.range), band: ofDomain(band) };
  }, [sides, set, axis, band]);

  const domainStart = lerp(axis.range.startMs, band.startMs, zoom);
  const domainEnd = lerp(axis.range.endMs, band.endMs, zoom);
  const floor = lerp(ends.full.floor, ends.band.floor, zoom);
  const plot = React.useMemo(
    () => ({ left: 30, top: 8, width: Math.max(0, width - 38), height: height - 30 }),
    [width, height]
  );
  const span = Math.max(1e-9, domainEnd - domainStart);
  const xOf = (x: number) => plot.left + ((x - domainStart) / span) * plot.width;
  const yOf = (db: number) => plot.top + (Math.max(floor, Math.min(0, db)) / floor) * plot.height;
  const inDomain = (x: number | undefined | null) =>
    x !== undefined && x !== null && x >= domainStart - 1e-6 && x <= domainEnd + 1e-6
      ? x
      : undefined;

  // 곡선은 보는 범위가 바뀔 때만 다시 뽑는다(재생 점이 움직일 때는 그대로)
  const curves = React.useMemo(() => {
    const domain = { startMs: domainStart, endMs: domainEnd };
    const domainSpan = Math.max(1e-9, domainEnd - domainStart);
    const yAt = (db: number) => plot.top + (Math.max(floor, Math.min(0, db)) / floor) * plot.height;
    return (['a', 'b'] as const).map((key) => {
      const samples = sampleCurve(
        sides[key].loudness,
        set,
        axis,
        sides[key].window,
        domain,
        SAMPLES
      );
      const offset = lerp(ends.full.peaks[key], ends.band.peaks[key], zoom);
      const values = samples.map((value) => (value === null ? null : value - offset));
      const xs = values.map((_, index) => plot.left + (index / (SAMPLES - 1)) * plot.width);
      let path = '';
      values.forEach((value, index) => {
        if (value === null) return;
        path += `${path === '' || values[index - 1] === null ? 'M' : 'L'}${xs[index].toFixed(1)},${yAt(value).toFixed(1)}`;
      });
      const valueAtX = (x: number): number | null => {
        const position = ((x - domainStart) / domainSpan) * (SAMPLES - 1);
        const lower = Math.max(0, Math.min(SAMPLES - 1, Math.floor(position)));
        const upper = Math.min(SAMPLES - 1, lower + 1);
        const low = values[lower];
        const high = values[upper];
        if (low === null || high === null) return low ?? high;
        return low + (high - low) * (position - lower);
      };
      return { key, path, valueAtX };
    });
  }, [domainStart, domainEnd, floor, plot, sides, set, axis, ends, zoom]);
  // 듣는 쪽 재생 점은 웹에서 흐른 시간만큼 앞으로 그린다. 기준 시각 축이면 1ms 에 1ms, 진행률 축이면 악장 길이로 나눈다
  const activeWindow = sides[active].window;
  const ratePerMs = axis.reference
    ? 1
    : 1 / Math.max(1, activeWindow.range.endMs - activeWindow.range.startMs);
  const glided = useGlideAxis(positions[active], playing, ratePerMs, axis.range.endMs);
  const shownPositions = { ...positions, [active]: glided };
  // 안 듣는 쪽을 먼저 그려 듣는 쪽이 위에 오게 한다
  const order = active === 'a' ? [curves[1], curves[0]] : [curves[0], curves[1]];

  // 가로 눈금: 듣는 쪽 재생바 시각(늘인 바면 그 축), 없으면 악장 시각
  const clockAt = (x: number) => {
    if (clockOf) return clipClock(clockOf(x));
    const window = sides[active].window;
    return clipClock(sourceMsAt(set, axis, window, x) - window.range.startMs);
  };
  const bandShown = 1 - zoom;

  return (
    <View
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        zoomed
          ? t('두 연주의 고른 구간 음량 곡선을 같은 마디끼리 맞춰 겹친 그래프')
          : t('두 연주의 악장 전체 음량 곡선을 같은 마디끼리 맞춰 겹친 그래프')
      }
      className="w-full"
      style={{ height }}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Defs>
            {(['a', 'b'] as const).map((key) => {
              const x = inDomain(shownPositions[key]);
              return (
                <ClipPath key={key} id={`${clipBase}-${key}`}>
                  <Rect x={0} y={0} width={x !== undefined ? xOf(x) : 0} height={height} />
                </ClipPath>
              );
            })}
          </Defs>
          {replayed.map((range) => {
            const from = Math.max(domainStart, range.startMs);
            const to = Math.min(domainEnd, range.endMs);
            if (to <= from) return null;
            return (
              <Rect
                key={`replay-${range.startMs}`}
                x={xOf(from)}
                y={plot.top}
                width={xOf(to) - xOf(from)}
                height={plot.height}
                fill={withAlpha(scheme, 'info', 0.1)}
              />
            );
          })}
          {bandShown > 0.01 ? (
            <Rect
              x={xOf(band.startMs)}
              y={plot.top}
              width={Math.max(1, xOf(band.endMs) - xOf(band.startMs))}
              height={plot.height}
              fill={withAlpha(scheme, 'primary', 0.14 * bandShown)}
              stroke={withAlpha(scheme, 'primary', 0.45 * bandShown)}
              strokeWidth={1}
            />
          ) : null}
          {[0, floor / 2, floor].map((db, index) => (
            <React.Fragment key={index}>
              <Line
                x1={plot.left}
                x2={plot.left + plot.width}
                y1={yOf(db)}
                y2={yOf(db)}
                stroke={theme.border}
                strokeWidth={1}
              />
              <SvgText
                x={plot.left - 6}
                y={yOf(db) + 4}
                fontSize={10.5}
                textAnchor="end"
                fill={theme.foregroundSubtle}>
                {db === 0 ? '0' : `${Math.round(db)}`}
              </SvgText>
            </React.Fragment>
          ))}
          {[0, 0.5, 1].map((ratio) => (
            <SvgText
              key={ratio}
              x={plot.left + ratio * plot.width}
              y={height - 6}
              fontSize={10.5}
              textAnchor={ratio === 0 ? 'start' : ratio === 1 ? 'end' : 'middle'}
              fill={theme.foregroundSubtle}>
              {clockAt(domainStart + ratio * span)}
            </SvgText>
          ))}
          {order.map((curve) => {
            const on = curve.key === active;
            const x = inDomain(shownPositions[curve.key]);
            const y = x !== undefined ? curve.valueAtX(x) : null;
            const peakX = inDomain(zoom < 0.5 ? peaks[curve.key].full : peaks[curve.key].band);
            const peakY = peakX !== undefined ? curve.valueAtX(peakX) : null;
            return (
              <React.Fragment key={curve.key}>
                <Path
                  d={curve.path}
                  fill="none"
                  stroke={stroke[curve.key]}
                  strokeOpacity={on ? 0.45 : 0.25}
                  strokeWidth={on ? 1.8 : 1.6}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {on ? (
                  <Path
                    d={curve.path}
                    fill="none"
                    stroke={stroke[curve.key]}
                    strokeWidth={2.6}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    clipPath={`url(#${clipBase}-${curve.key})`}
                  />
                ) : null}
                {peakX !== undefined && peakY !== null ? (
                  <Circle
                    cx={xOf(peakX)}
                    cy={yOf(peakY)}
                    r={3}
                    fill={stroke[curve.key]}
                    fillOpacity={on ? 1 : 0.35}
                  />
                ) : null}
                {x !== undefined && y !== null ? (
                  on ? (
                    <>
                      <Circle
                        cx={xOf(x)}
                        cy={yOf(y)}
                        r={playing ? 8 : 7}
                        fill={stroke[curve.key]}
                        fillOpacity={0.25}
                      />
                      <Circle
                        cx={xOf(x)}
                        cy={yOf(y)}
                        r={5}
                        fill={stroke[curve.key]}
                        stroke={theme.surface1}
                        strokeWidth={2}
                      />
                    </>
                  ) : (
                    <Circle
                      cx={xOf(x)}
                      cy={yOf(y)}
                      r={4}
                      fill={theme.surface1}
                      stroke={stroke[curve.key]}
                      strokeOpacity={0.6}
                      strokeWidth={1.8}
                    />
                  )
                ) : null}
              </React.Fragment>
            );
          })}
        </Svg>
      ) : null}
      {/* 옅은 파랑(반복 맞춤)에 올리면 재생바와 같은 설명이 뜬다(웹) */}
      {width > 0 && Platform.OS === 'web'
        ? replayed.map((range) => {
            const from = Math.max(domainStart, range.startMs);
            const to = Math.min(domainEnd, range.endMs);
            if (to <= from) return null;
            return (
              <RepeatHint
                key={`hint-${range.startMs}`}
                text={range.hint}
                element={
                  <View
                    accessibilityLabel={range.hint}
                    className="absolute"
                    style={{
                      left: xOf(from),
                      top: plot.top,
                      width: xOf(to) - xOf(from),
                      height: plot.height,
                    }}
                  />
                }
              />
            );
          })
        : null}
      {/* 금색 구간을 누르면 확대한다 */}
      {width > 0 && !zoomed && zoom < 0.01 ? (
        <Pressable
          onPress={() => onZoom(true)}
          accessibilityRole="button"
          accessibilityLabel={t('고른 구간 곡선 크게 보기')}
          className="absolute web:cursor-zoom-in"
          style={{
            left: xOf(band.startMs),
            top: plot.top,
            width: Math.max(12, xOf(band.endMs) - xOf(band.startMs)),
            height: plot.height,
          }}
        />
      ) : null}
    </View>
  );
}

/** 확대 상태에서 「전체 보기」 */
export function MovementZoomOut({ onPress }: { onPress: () => void }) {
  useLocale();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="rounded-full border border-border-strong px-2.5 py-1 active:bg-surface-2 web:hover:bg-surface-2">
      <Text variant="caption" className="font-semibold text-foreground">
        {t('악장 전체 보기')}
      </Text>
    </Pressable>
  );
}
