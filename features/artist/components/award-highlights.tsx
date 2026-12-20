import { Text } from '@/components/ui/text';
import {
  type AwardHighlight,
  awardHighlightResult,
  pickAwardHighlights,
} from '@/features/artist/lib/award-highlights';
import { t, useLocale } from '@/lib/i18n';
import { THEME } from '@/lib/theme';
import { cn } from '@/lib/utils';
import type { ArtistAward } from '@/types/models';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { View } from 'react-native';
import { ScrollView } from '@/components/ui/scroll-view';
import Svg, { G, Path } from 'react-native-svg';

/** 월계관 한쪽: 가지 곡선과 그 위 잎 11장(캔버스 Artist 보드의 40×34 그림) */
const BRANCH =
  'M20.61 27.11L20.02 27.12 19.43 27.11 18.83 27.08 18.24 27.03 17.65 26.96 17.06 26.87 16.48 26.76 15.90 26.64 15.33 26.49 14.76 26.32 14.19 26.13 13.64 25.93 13.09 25.70 12.54 25.46 12.01 25.20 11.49 24.92 10.97 24.63 10.47 24.31 9.97 23.98 9.49 23.64 9.02 23.27 8.56 22.90 8.12 22.50 7.69 22.09 7.27 21.67 6.87 21.24 6.48 20.79 6.11 20.32 5.75 19.85 5.41 19.36 5.09 18.86 4.78 18.36 4.49 17.84 4.22 17.31 3.96 16.77 3.73 16.23 3.51 15.67 3.31 15.11 3.13 14.55 2.97 13.98 2.83 13.40 2.71 12.82 2.61 12.23 2.53 11.64 2.47 11.05 2.43 10.46 2.40 9.87 2.40 9.27 2.42 8.68 2.46 8.09 2.52 7.50 2.59 6.91 2.69 6.32 2.81 5.74 2.95 5.16 3.10 4.59 3.28 4.02 3.48 3.46 3.69 2.91 3.92 2.36';
const LEAVES: readonly [string, number, number, number][] = [
  ['M0 0C2.21-2.47 5.68-2.47 7.89 0C5.68 2.47 2.21 2.47 0 0Z', 15.63, 26.57, 160.4],
  ['M0 0C1.83-2.13 4.69-2.13 6.52 0C4.69 2.13 1.83 2.13 0 0Z', 15.63, 26.57, 234.4],
  ['M0 0C2.02-2.26 5.19-2.26 7.21 0C5.19 2.26 2.02 2.26 0 0Z', 9.76, 23.84, 181.6],
  ['M0 0C1.67-1.94 4.29-1.94 5.96 0C4.29 1.94 1.67 1.94 0 0Z', 9.76, 23.84, 255.6],
  ['M0 0C1.83-2.04 4.7-2.04 6.53 0C4.7 2.04 1.83 2.04 0 0Z', 5.28, 19.17, 202.8],
  ['M0 0C1.51-1.76 3.89-1.76 5.4 0C3.89 1.76 1.51 1.76 0 0Z', 5.28, 19.17, 276.8],
  ['M0 0C1.64-1.83 4.21-1.83 5.85 0C4.21 1.83 1.64 1.83 0 0Z', 2.79, 13.19, 224],
  ['M0 0C1.35-1.58 3.48-1.58 4.83 0C3.48 1.58 1.35 1.58 0 0Z', 2.79, 13.19, 298],
  ['M0 0C1.45-1.62 3.72-1.62 5.17 0C3.72 1.62 1.45 1.62 0 0Z', 2.62, 6.72, 245.2],
  ['M0 0C1.2-1.39 3.08-1.39 4.27 0C3.08 1.39 1.2 1.39 0 0Z', 2.62, 6.72, 319.2],
  ['M0 0C1.22-1.55 3.14-1.55 4.36 0C3.14 1.55 1.22 1.55 0 0Z', 3.92, 2.36, 288],
];

function LaurelHalf({ color }: { color: string }) {
  return (
    <>
      <Path d={BRANCH} fill="none" stroke={color} strokeWidth={1.1} strokeLinecap="round" />
      {LEAVES.map(([d, x, y, angle]) => (
        <Path
          key={`${x}-${y}-${angle}`}
          d={d}
          fill={color}
          transform={`translate(${x} ${y}) rotate(${angle})`}
        />
      ))}
    </>
  );
}

/** 월계관과 가운데 순위 숫자. 숫자는 앱에서도 같은 글꼴로 보이게 SVG 글자가 아니라 Text 로 겹친다 */
function Laurel({ rank, width }: { rank: number | null; width: number }) {
  const { colorScheme } = useColorScheme();
  const color = THEME[colorScheme === 'dark' ? 'dark' : 'light'].primary;
  const height = Math.round((width * 34) / 40);
  return (
    <View style={{ width, height }} className="items-center justify-center">
      <Svg width={width} height={height} viewBox="0 0 40 34" style={{ position: 'absolute' }}>
        <G>
          <LaurelHalf color={color} />
        </G>
        <G transform="translate(40 0) scale(-1 1)">
          <LaurelHalf color={color} />
        </G>
      </Svg>
      {rank !== null && rank < 10 ? (
        <Text
          className="font-bold text-primary"
          style={{
            fontSize: Math.round(width * 0.42),
            lineHeight: Math.round(width * 0.5),
            marginTop: -Math.round(height * 0.18),
          }}>
          {String(rank)}
        </Text>
      ) : null}
    </View>
  );
}

function useHighlights(awards: readonly ArtistAward[] | undefined): AwardHighlight[] {
  const { locale } = useLocale();
  return React.useMemo(() => pickAwardHighlights(awards ?? []), [awards, locale]);
}

/**
 * 연주자 머리의 대표 수상 배지(최대 3개). 넓은 화면은 단추 줄 오른쪽에 세로 줄로 나눠 놓고,
 * 좁은 화면은 단추 줄 아래 가로로 넘기는 카드 줄로 놓는다. 고르는 규칙은 lib/award-highlights.
 */
export function AwardHighlights({
  awards,
  wide,
  className,
}: {
  awards: readonly ArtistAward[] | undefined;
  wide: boolean;
  className?: string;
}) {
  const { locale } = useLocale();
  const highlights = useHighlights(awards);
  if (highlights.length === 0) return null;

  if (wide) {
    return (
      <View
        accessibilityRole="list"
        accessibilityLabel={t('대표 수상')}
        className={cn('flex-row items-center gap-5', className)}>
        {highlights.map((item, index) => (
          <React.Fragment key={item.key}>
            {index > 0 ? <View className="h-7 w-px bg-border-strong" /> : null}
            <View className="flex-row items-center gap-2">
              <Laurel rank={item.rank} width={40} />
              <View>
                <Text numberOfLines={1} className="text-micro text-foreground-muted">
                  {item.name}
                </Text>
                <Text numberOfLines={1} className="text-body-sm font-bold text-foreground">
                  {awardHighlightResult(item, locale)}
                </Text>
              </View>
            </View>
          </React.Fragment>
        ))}
      </View>
    );
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={t('대표 수상')}
      className={cn('-mx-4', className)}
      contentContainerClassName="gap-2 px-4">
      {highlights.map((item) => (
        <View
          key={item.key}
          className="flex-row items-center gap-2.5 rounded-xl border border-border bg-surface-1 py-2.5 pl-3 pr-3.5">
          <Laurel rank={item.rank} width={30} />
          <View>
            <Text numberOfLines={1} className="text-label font-semibold text-foreground">
              {item.name}
            </Text>
            <Text numberOfLines={1} className="mt-0.5 text-label text-primary">
              {awardHighlightResult(item, locale)}
            </Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
