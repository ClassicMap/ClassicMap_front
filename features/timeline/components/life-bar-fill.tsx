import * as React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

interface LifeBarFillProps {
  color: string;
  /** 왼쪽(태어난 쪽)·오른쪽 불투명도 */
  fromOpacity: number;
  toOpacity: number;
  /** 생애가 창 오른쪽 밖으로 이어지면 끝을 이만큼(px) 투명하게 흐린다 */
  fadeEnd: number;
  width: number;
}

/**
 * 생애 막대의 시대 색 채움. 왼쪽이 진하고 오른쪽으로 옅어진다.
 * NativeWind 그라디언트는 웹에서만 되므로 SVG 로 그린다(Scrim 과 같은 방식).
 */
export function LifeBarFill({ color, fromOpacity, toOpacity, fadeEnd, width }: LifeBarFillProps) {
  const id = React.useId().replace(/:/g, '');
  const fadeAt = fadeEnd > 0 && width > fadeEnd ? 1 - fadeEnd / width : 1;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={color} stopOpacity={fromOpacity} />
            <Stop offset={fadeAt} stopColor={color} stopOpacity={toOpacity} />
            <Stop offset="1" stopColor={color} stopOpacity={fadeAt < 1 ? 0 : toOpacity} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
