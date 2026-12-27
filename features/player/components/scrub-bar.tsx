import { Slider } from '@/components/ui/slider';
import { useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { Platform } from 'react-native';

interface ScrubBarProps {
  /** 0~1 */
  value: number;
  /** 끄는 동안 계속 부른다 */
  onScrub?: (value: number) => void;
  /** 놓거나 누른 자리 */
  onCommit: (value: number) => void;
  label: string;
  /** 스크린리더·툴팁에 읽을 값 */
  valueText: (value: number) => string;
  /** 키보드 한 칸 */
  step?: number;
  disabled?: boolean;
  /** 표시는 그대로 두고 옮기기만 막는다(살짝 흐리게). 위에 겹친 표시의 설명은 그대로 뜬다 */
  locked?: boolean;
  /** 끄는 동안 손잡이 위에 값 말풍선을 띄운다 */
  tooltip?: boolean;
  /** 채움 색 (CSS) */
  fill?: string;
  /** 영상 위(어두운 바탕)에 놓이는지. 밝은 테마에서도 흰 줄로 그린다 */
  onVideo?: boolean;
  /** 줄 위에 겹쳐 그릴 것(구간 띠·눈금). 줄을 기준으로 absolute 로 놓는다 */
  marks?: React.ReactNode;
  /** bar: 재생 바의 얇은 줄. large: 화면 전체 재생 창(누르는 곳 44, 줄 6, 손잡이 16 을 늘 보인다) */
  size?: 'bar' | 'large';
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** 누른 자리 그대로 가도록 값의 눈금은 촘촘하게 두고, 키보드 한 칸(step)은 따로 처리한다 */
const POINTER_STEP = 0.001;

/** 화면 전체 재생 창의 큰 막대. 손가락으로 쓰니 손잡이를 늘 보인다 */
const LARGE_CLASSES = {
  control: 'h-11',
  track: 'h-1.5 bg-border-strong',
  thumb: 'size-4',
};

/** PageUp/PageDown 은 ←→ 의 몇 배를 가나 */
const LARGE_STEPS = 2;

/**
 * 재생 위치·볼륨 슬라이더. 누른 자리로 바로 가고 끌면 따라간다. 평소에는 얇은 줄이고 마우스를 올리거나
 * 끌거나 키보드로 포커스하면 줄이 굵어지고 손잡이가 보인다.
 * 포커스가 있을 때 ←→는 이 슬라이더만 움직인다 (화면의 연주자 전환 단축키와 겹치지 않게 전파를 끊는다).
 */
export function ScrubBar({
  value,
  onScrub,
  onCommit,
  label,
  valueText,
  step = 0.05,
  disabled: disabledProp = false,
  locked = false,
  tooltip = false,
  fill,
  onVideo = false,
  marks,
  size = 'bar',
}: ScrubBarProps) {
  useLocale();
  const disabled = disabledProp || locked;
  const [dragValue, setDragValue] = React.useState<number | null>(null);
  const shown = dragValue ?? clamp(value);
  // 끄는 중에 꺼지면(곡이 바뀌어 길이를 모르는 순간 등) 놓음 알림 없이 끝나므로 끌던 값을 버린다
  React.useEffect(() => {
    if (disabled) setDragValue(null);
  }, [disabled]);

  const onThumbKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = value + step;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = value - step;
    // 값의 범위가 0~1 이라 Base UI 의 기본 큰 걸음(10)을 그대로 두면 한 번에 끝으로 간다
    else if (event.key === 'PageUp') next = value + step * LARGE_STEPS;
    else if (event.key === 'PageDown') next = value - step * LARGE_STEPS;
    else if (event.key === 'Home' || event.key === 'End') event.stopPropagation();
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    // 눈금(POINTER_STEP)이 아니라 step 만큼 옮기려고 Base UI 의 화살표 처리를 건너뛴다
    (event as { preventBaseUIHandler?: () => void }).preventBaseUIHandler?.();
    onCommit(clamp(next));
  };

  return (
    <Slider
      value={shown}
      min={0}
      max={1}
      step={POINTER_STEP}
      largeStep={step * LARGE_STEPS}
      disabled={disabled}
      className={
        locked
          ? Platform.select({ web: 'data-[disabled]:opacity-70', default: 'opacity-70' })
          : undefined
      }
      aria-label={label}
      getAriaValueText={valueText}
      indicatorColor={onVideo ? '#FFFFFF' : fill}
      trackChildren={marks}
      onValueChange={(next) => {
        setDragValue(next);
        onScrub?.(next);
      }}
      onValueCommitted={(next) => {
        setDragValue(null);
        onCommit(next);
      }}
      onThumbKeyDown={onThumbKeyDown}
      classNames={
        size === 'large'
          ? LARGE_CLASSES
          : {
              track: cn(
                'transition-[height] duration-100 group-hover/slider:h-1.5 group-data-[dragging]/slider:h-1.5 group-data-[disabled]/slider:h-1',
                onVideo && 'bg-white/25'
              ),
              // 앱은 마우스를 올릴 수 없으니 손잡이를 늘 보인다
              thumb: cn(
                Platform.select({
                  web: 'size-0 transition-[width,height] duration-100 group-hover/slider:size-3 group-data-[dragging]/slider:size-3 has-[:focus-visible]:size-3 group-data-[disabled]/slider:size-0',
                  default: disabled ? 'opacity-0' : '',
                }),
                onVideo && 'bg-white'
              ),
            }
      }
      thumbChildren={
        tooltip && dragValue !== null && Platform.OS === 'web' ? (
          <div
            style={{
              position: 'absolute',
              bottom: 17,
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '2px 6px',
              borderRadius: 6,
              background: 'hsl(var(--foreground))',
              color: 'hsl(var(--background))',
              font: '600 11px/16px ui-monospace, SFMono-Regular, Menlo, monospace',
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}>
            {valueText(shown)}
          </div>
        ) : null
      }
    />
  );
}
