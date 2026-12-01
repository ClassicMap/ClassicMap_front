import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * 손끝 신호. 앱에서만 울리고 웹은 아무것도 하지 않는다.
 * 드물게 쓴다: 로그인·가입 같은 제출의 성공·실패, 탭 바꾸기 같은 고르기.
 */
const NATIVE = Platform.OS !== 'web';

export const haptics = {
  success: () => {
    if (NATIVE) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  },
  error: () => {
    if (NATIVE) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  },
  select: () => {
    if (NATIVE) void Haptics.selectionAsync();
  },
};
