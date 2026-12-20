import { useLocale } from '@/lib/i18n';
import { cssInterop } from 'nativewind';
import * as React from 'react';
import type { ColorValue } from 'react-native';
import Svg, { Path, type SvgProps } from 'react-native-svg';

type PlayGlyphProps = Omit<SvgProps, 'viewBox' | 'width' | 'height' | 'color'> & {
  /** 삼각형 높이. 폭은 높이의 14/16 */
  size?: number;
  color?: ColorValue;
};

/**
 * 원 재생 단추 안의 재생 삼각형. 모서리를 둥글게 깎은 꼭 맞는 모양이라 원 안에 넣으면
 * 무게중심이 왼쪽으로 쏠려 보여서 높이의 12% 만큼 오른쪽으로 옮겨 그린다(스포티파이 iOS 실측).
 */
function PlayGlyph({ size = 16, color = 'currentColor', style, ...rest }: PlayGlyphProps) {
  useLocale();
  return (
    <Svg
      width={Math.round((size * 14) / 16)}
      height={size}
      viewBox="0 0 14 16"
      style={[{ marginLeft: Math.round(size * 0.12) }, style]}
      {...rest}>
      <Path
        d="M1.5 1.4v13.2c0 1 1.1 1.6 1.9 1l9.9-6.6a1.2 1.2 0 0 0 0-2L3.4.4c-.8-.6-1.9 0-1.9 1z"
        fill={color}
      />
    </Svg>
  );
}

cssInterop(PlayGlyph, {
  className: {
    target: 'style',
    nativeStyleToProp: { color: 'color' },
  },
});

export { PlayGlyph };
