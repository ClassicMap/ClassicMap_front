import { Icon } from '@/components/ui/icon';
import type { AuthSubmitStatus } from '@/features/auth/lib/use-auth-submit';
import { THEME } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { CheckIcon } from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import * as React from 'react';
import { ActivityIndicator, View } from 'react-native';

interface SubmitMarkProps {
  status: AuthSubmitStatus;
  /** 채운 단추(primary) 위인지, 테두리 단추(글자색) 위인지 */
  tone: 'primary' | 'plain';
  /** 쉴 때 보일 것(소셜 로고 등). 없으면 쉴 때는 아무것도 그리지 않는다 */
  idle?: React.ReactNode;
}

/** 제출 단추 앞의 표시: 쉴 때는 `idle`, 보내는 중엔 도는 표시, 성공하면 ✓ */
export function SubmitMark({ status, tone, idle }: SubmitMarkProps) {
  const { colorScheme } = useColorScheme();
  const colors = THEME[colorScheme === 'dark' ? 'dark' : 'light'];
  if (status === 'idle') return idle ? <>{idle}</> : null;
  return (
    <View className="size-[18px] items-center justify-center">
      {status === 'pending' ? (
        <ActivityIndicator
          size="small"
          color={tone === 'primary' ? colors.primaryForeground : colors.foreground}
        />
      ) : (
        <Icon
          as={CheckIcon}
          size={18}
          strokeWidth={2.5}
          className={cn(tone === 'primary' ? 'text-primary-foreground' : 'text-foreground')}
        />
      )}
    </View>
  );
}
