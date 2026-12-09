import { cn } from '@/lib/utils';
import * as React from 'react';
import { PanResponder, View } from 'react-native';

import type { SliderProps } from './types';

const THUMB = 16;

/**
 * 앱 구현. @rn-primitives/slider 는 끌기를 구현하지 않아(접근성 동작만) 직접 그린다.
 * 누른 자리로 바로 가고 끌면 따라간다. 스크린리더는 「조절 가능」으로 읽고 위·아래로 쓸어 한 눈금씩 옮긴다.
 * 웹 구현은 index.web.tsx (Base UI)
 */
function Slider({
  value,
  onValueChange,
  onValueCommitted,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  'aria-label': ariaLabel,
  getAriaValueText,
  className,
  classNames,
  indicatorColor,
  trackChildren,
  thumbChildren,
}: SliderProps) {
  const [width, setWidth] = React.useState(0);
  const [dragValue, setDragValue] = React.useState<number | null>(null);
  const origin = React.useRef(0);
  const latest = React.useRef({ width, min, max, step, disabled, onValueChange, onValueCommitted });
  latest.current = { width, min, max, step, disabled, onValueChange, onValueCommitted };

  const pan = React.useMemo(() => {
    const valueAt = (x: number) => {
      const current = latest.current;
      if (current.width <= 0) return current.min;
      const ratio = Math.max(0, Math.min(1, x / current.width));
      const raw = current.min + ratio * (current.max - current.min);
      const snapped = current.min + Math.round((raw - current.min) / current.step) * current.step;
      return Math.max(current.min, Math.min(current.max, snapped));
    };
    /** 가로로 이만큼 움직이면 끌기로 본다(그 전에는 스크롤이 손짓을 가져갈 수 있다) */
    const DRAG_SLOP = 6;
    let dragging = false;
    return PanResponder.create({
      // 누른 자리로 가기(탭)를 받으려고 처음부터 손짓을 맡되, 값은 손을 떼거나 가로로 끌기 시작할 때 바꾼다
      onStartShouldSetPanResponder: () => !latest.current.disabled,
      onMoveShouldSetPanResponder: (_event, gesture) =>
        !latest.current.disabled && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderGrant: (event) => {
        origin.current = event.nativeEvent.locationX;
        dragging = false;
      },
      onPanResponderMove: (_event, gesture) => {
        if (!dragging) {
          if (Math.abs(gesture.dx) < DRAG_SLOP || Math.abs(gesture.dx) < Math.abs(gesture.dy))
            return;
          dragging = true;
        }
        const next = valueAt(origin.current + gesture.dx);
        setDragValue(next);
        latest.current.onValueChange?.(next);
      },
      onPanResponderRelease: (_event, gesture) => {
        setDragValue(null);
        latest.current.onValueCommitted?.(valueAt(origin.current + (dragging ? gesture.dx : 0)));
        dragging = false;
      },
      // 가로로 끄는 중에는 스크롤에 넘기지 않는다. 세로로 움직이기 시작했으면 스크롤이 가져간다
      onPanResponderTerminationRequest: () => !dragging,
      // 다른 손짓에 넘어가면: 끄는 중이었으면 끌던 자리에서 놓은 것으로 치고, 아니면 아무것도 바꾸지 않는다
      onPanResponderTerminate: (_event, gesture) => {
        setDragValue(null);
        if (dragging) latest.current.onValueCommitted?.(valueAt(origin.current + gesture.dx));
        dragging = false;
      },
    });
  }, []);

  const shown = dragValue ?? Math.max(min, Math.min(max, value));
  const ratio = max > min ? (shown - min) / (max - min) : 0;
  const nudge = (direction: 1 | -1) => {
    const next = Math.max(min, Math.min(max, shown + direction * step));
    onValueChange?.(next);
    onValueCommitted?.(next);
  };

  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={ariaLabel}
      accessibilityState={{ disabled }}
      accessibilityValue={{ min, max, now: shown, text: getAriaValueText?.(shown) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => {
        if (disabled) return;
        if (event.nativeEvent.actionName === 'increment') nudge(1);
        if (event.nativeEvent.actionName === 'decrement') nudge(-1);
      }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      className={cn(
        'h-8 min-w-0 flex-1 justify-center',
        disabled && 'opacity-50',
        className,
        classNames?.control
      )}>
      <View pointerEvents="none" className={cn('h-1 rounded-full bg-surface-3', classNames?.track)}>
        {trackChildren}
        <View
          className={cn('h-full rounded-full bg-foreground', classNames?.indicator)}
          style={[
            { width: `${ratio * 100}%` },
            indicatorColor ? { backgroundColor: indicatorColor } : null,
          ]}
        />
      </View>
      <View
        pointerEvents="none"
        className={cn('absolute rounded-full bg-foreground', classNames?.thumb)}
        style={{ width: THUMB, height: THUMB, left: ratio * width - THUMB / 2 }}>
        {thumbChildren}
      </View>
    </View>
  );
}

export { Slider };
