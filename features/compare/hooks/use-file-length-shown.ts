import { Platform } from 'react-native';

import { useFullMediaShown } from '@/lib/player/full-media-mode';
import { useNativeVideoMode } from '@/lib/player/native-video-mode';

/**
 * 연주 길이를 원본 파일 기준(악장 길이)으로 적을지. 재생 스토어가 원본 파일로 트는 조건과 같다:
 * 스위치가 켜졌고, 앱이면 클립 방식일 때. 스위치는 굳히지 않고 엿본다(`useFullMediaShown`)
 */
export function useFileLengthShown(): boolean {
  const shown = useFullMediaShown();
  const nativeVideo = useNativeVideoMode();
  return shown && (Platform.OS === 'web' || nativeVideo === 'clip');
}
