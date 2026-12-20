import { Slider } from '@/components/ui/slider';
import { Text } from '@/components/ui/text';
import type { CenturyWindow } from '@/features/timeline/lib/century-window';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { View } from 'react-native';

/** 눈금 줄 높이. 누르는 곳이 44px 은 되게 한다 */
export const RULER_HEIGHT = 44;
/** 눈금 아래 끝(세로선이 여기서 시작한다) */
export const RULER_TICK_BOTTOM = 32;
const THUMB = 16;

interface YearRulerProps {
  window: CenturyWindow;
  width: number;
  year: number;
  onYearChange: (year: number) => void;
}

/**
 * 10년 눈금과 고른 해 표시(▼). 눈금 위를 누르거나 끌어 해를 옮긴다.
 * 끌기·키보드(←→, Shift·PageUp/PageDown 10년)·스크린리더는 Slider 프리미티브가 맡는다.
 */
export function YearRuler({ window, width, year, onYearChange }: YearRulerProps) {
  useLocale();
  const span = window.to - window.from;
  const ppy = width / span;
  const x = (value: number) => (value - window.from) * ppy;
  const sliderLeft = x(window.minYear);
  const sliderWidth = Math.max(1, x(window.maxYear) - sliderLeft);

  return (
    <View style={{ width, height: RULER_HEIGHT }}>
      <Ticks window={window} ppy={ppy} />
      <View
        className="absolute top-0"
        style={{ left: sliderLeft, width: sliderWidth, height: RULER_HEIGHT }}>
        <Slider
          value={year}
          min={window.minYear}
          max={window.maxYear}
          step={1}
          largeStep={10}
          aria-label={t('연도')}
          getAriaValueText={(value) => String(value)}
          onValueChange={onYearChange}
          // 앱 슬라이더는 누르기만 하면 놓을 때만 알린다
          onValueCommitted={onYearChange}
          className="w-full flex-none"
          classNames={{
            // 눈금 위에서 세로로 쓸면 화면이 스크롤되게 둔다(가로 끌기만 슬라이더가 받는다)
            control: 'h-11 web:cursor-ew-resize web:touch-pan-y',
            track: 'h-full rounded-none bg-transparent',
            indicator: 'hidden',
            thumb: 'size-4 bg-transparent shadow-none',
          }}
          thumbChildren={<Marker />}
        />
      </View>
    </View>
  );
}

/** 손잡이(16×16, 눈금 줄 가운데)에 붙는 ▼. 눈금 아래 끝 바로 밑에 온다 */
function Marker() {
  const top = RULER_TICK_BOTTOM - 2 - (RULER_HEIGHT / 2 - THUMB / 2);
  return (
    <View
      pointerEvents="none"
      className="absolute left-0.5 border-t-foreground"
      style={{
        top,
        width: 0,
        height: 0,
        borderLeftWidth: 6,
        borderRightWidth: 6,
        borderTopWidth: 8,
        borderLeftColor: 'transparent',
        borderRightColor: 'transparent',
      }}
    />
  );
}

function TicksBase({ window, ppy }: { window: CenturyWindow; ppy: number }) {
  // 넓으면 한 해마다 작은 눈금·10년마다 이름, 좁으면 5년마다 작은 눈금·20년마다 이름
  const fine = ppy >= 6;
  const minorStep = fine ? 1 : 5;
  const labelStep = fine ? 10 : 20;
  const strongStep = fine ? 50 : 100;
  const ticks: React.ReactNode[] = [];
  for (
    let year = Math.ceil(window.from / minorStep) * minorStep;
    year <= window.to;
    year += minorStep
  ) {
    const left = (year - window.from) * ppy;
    const labeled = year % labelStep === 0;
    const decade = year % 10 === 0;
    const height = labeled ? 8 : decade ? 5 : 3;
    ticks.push(
      <View
        key={`t${year}`}
        className={cn(
          'absolute w-px',
          labeled ? 'bg-foreground-muted' : decade ? 'bg-foreground-subtle' : 'bg-foreground-faint'
        )}
        style={{ left, top: RULER_TICK_BOTTOM - height, height }}
      />
    );
    // 창 양 끝 이름은 반쯤 잘리므로 눈금만 둔다
    if (labeled && year !== window.from && year !== window.to) {
      const strong = year % strongStep === 0;
      ticks.push(
        <View
          key={`l${year}`}
          className="absolute top-0.5 w-12 items-center"
          style={{ left: left - 24 }}>
          <Text
            className={cn(
              'tabular-nums',
              strong
                ? 'text-caption font-semibold text-foreground-muted'
                : 'text-[11px] leading-4 text-foreground-subtle'
            )}>
            {year}
          </Text>
        </View>
      );
    }
  }
  return (
    <View pointerEvents="none" className="absolute inset-0">
      {ticks}
    </View>
  );
}

const Ticks = React.memo(TicksBase);
