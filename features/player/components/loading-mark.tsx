import { t, useLocale } from '@/lib/i18n';
import { THEME } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { useColorScheme } from 'nativewind';
import { ActivityIndicator, View } from 'react-native';

/** 원본 파일을 1초 넘게 기다릴 때 재생 막대·단추 자리에 띄우는 도는 표시 */
export function LoadingMark({ className }: { className?: string }) {
  useLocale();
  const { colorScheme } = useColorScheme();
  const colors = THEME[colorScheme === 'dark' ? 'dark' : 'light'];
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={t('불러오는 중…')}
      className={cn('items-center justify-center', className)}>
      <ActivityIndicator size="small" color={colors.foregroundMuted} />
    </View>
  );
}
