import { useLocale } from '@/lib/i18n';
import * as React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

interface ScrimProps {
  /** 진한 쪽. bottom이면 아래가 진하고 위로 갈수록 투명해진다 */
  from?: 'bottom' | 'left' | 'top';
  color?: string;
  opacity?: number;
  /** 진한 쪽에서 몇 %까지 그라디언트를 깔지 */
  extent?: number;
  /** 여러 단계로 짙어지는 막. 주면 opacity·extent 대신 쓴다. offset 은 진한 쪽 반대편(0)에서 진한 쪽(1)까지 */
  stops?: readonly { offset: number; opacity: number }[];
  style?: ViewStyle;
}

/**
 * 이미지 위 글자를 읽히게 하는 그라디언트 막 (설계 문서 4.5).
 * NativeWind 그라디언트 클래스는 웹에서만 동작해서 SVG로 그린다.
 */
function Scrim({
  from = 'bottom',
  color = '#000',
  opacity = 0.72,
  extent = 60,
  stops,
  style,
}: ScrimProps) {
  useLocale();
  const id = React.useId().replace(/:/g, '');
  const vector =
    from === 'bottom'
      ? { x1: '0', y1: '1', x2: '0', y2: '0' }
      : from === 'top'
        ? { x1: '0', y1: '0', x2: '0', y2: '1' }
        : { x1: '0', y1: '0', x2: '1', y2: '0' };
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} {...vector}>
            {stops
              ? // 그라디언트는 진한 쪽(0)에서 시작하므로 거꾸로 놓는다
                [...stops]
                  .reverse()
                  .map((stop) => (
                    <Stop
                      key={stop.offset}
                      offset={String(1 - stop.offset)}
                      stopColor={color}
                      stopOpacity={stop.opacity}
                    />
                  ))
              : [
                  <Stop key="dense" offset="0" stopColor={color} stopOpacity={opacity} />,
                  <Stop
                    key="clear"
                    offset={String(extent / 100)}
                    stopColor={color}
                    stopOpacity={0}
                  />,
                ]}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export { Scrim };
