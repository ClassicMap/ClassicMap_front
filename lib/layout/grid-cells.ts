import type { ViewStyle } from 'react-native';

/**
 * 같은 너비 칸을 줄 세우는 격자(flex-wrap).
 *
 * 칸 너비를 잰 폭의 px 로 주면, 대기열을 열어 본문이 300ms 동안 줄어드는 동안 잰 폭이 한 프레임씩 늦어
 * 칸이 줄에 안 들어가고 아랫줄로 떨어졌다 돌아온다. 그래서 칸 너비는 줄의 비율(`100 / 열 수 %`)로 주고,
 * 열 사이 간격은 칸 양옆 여백(gap/2)과 줄의 음수 여백(-gap/2)으로 낸다. 폭이 줄면 칸도 그 자리에서 같이 줄고,
 * 열 수는 잰 폭이 문턱을 넘을 때만 바뀐다.
 *
 * 줄은 양옆으로 gap/2 씩 넓어지므로 줄 자체를 재면 `gridVisibleWidth` 로 보이는 폭을 구한다
 */
export function gridRowStyle(gap: number, rowGap: number): ViewStyle {
  return { marginHorizontal: -gap / 2, rowGap };
}

/** 열 수가 정해진 칸. 열 수를 아직 모르면(폭을 재기 전) `fallbackWidth` px 칸 */
export function gridCellStyle(columns: number, gap: number, fallbackWidth?: number): ViewStyle {
  if (columns > 0) return { width: `${100 / columns}%`, paddingHorizontal: gap / 2 };
  return fallbackWidth !== undefined
    ? { width: fallbackWidth + gap, paddingHorizontal: gap / 2 }
    : { paddingHorizontal: gap / 2 };
}

/** `gridRowStyle` 줄을 잰 폭 → 보이는 폭. 재기 전(0)이면 0 */
export function gridVisibleWidth(measured: number, gap: number): number {
  return measured > 0 ? Math.max(0, measured - gap) : 0;
}
