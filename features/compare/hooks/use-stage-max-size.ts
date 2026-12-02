import { Platform, useWindowDimensions, type ViewStyle } from 'react-native';

/** 영상(16:9) 높이가 화면 높이의 이만큼을 넘지 않게 한다 */
const MAX_HEIGHT_RATIO = 0.6;

/**
 * 비교 영상 자리(16:9)의 최대 크기(앱). 가로로 눕힌 폰은 폭이 넓고 높이가 낮아서, 폭에 맞춘 16:9 영상이
 * 화면보다 커져 한 번에 다 보이지 않았다. 폭만 막으면 높이는 막기 전 폭으로 계산돼서 높이도 함께 막는다.
 * 웹은 셸 레이아웃이 정하므로 제한하지 않는다
 */
export function useStageMaxSize(): ViewStyle | undefined {
  const { height } = useWindowDimensions();
  if (Platform.OS === 'web') return undefined;
  const maxHeight = Math.round(height * MAX_HEIGHT_RATIO);
  return { maxHeight, maxWidth: Math.round((maxHeight * 16) / 9) };
}
