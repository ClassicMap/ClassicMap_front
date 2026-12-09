import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import { comparePlayer, useComparePlayer } from '@/lib/player/compare-player-store';
import { continueOffered } from '@/lib/player/play-window';
import { cn } from '@/lib/utils';
import { Pressable } from 'react-native';

/** 원본 파일을 띠 창으로 듣다 띠 끝 3초 전부터 창 끝까지 참(클립이면 늘 거짓) */
export function useContinueOffered(): boolean {
  return useComparePlayer((state) =>
    continueOffered(state.source, state.sourceSec, state.current?.media)
  );
}

/**
 * 「계속 듣기」: 하이라이트만 듣는 곡을 띠 끝에서 넘기지 않고 작품 끝까지 이어 간다.
 * 띄울 때가 아니면 아무것도 그리지 않는다
 */
export function ContinueButton({ className }: { className?: string }) {
  useLocale();
  const offered = useContinueOffered();
  if (!offered) return null;
  return (
    <Pressable
      onPress={() => comparePlayer.continueListening()}
      accessibilityRole="button"
      accessibilityHint={t('하이라이트 뒤로 곡 끝까지 이어 들어요')}
      hitSlop={6}
      className={cn(
        'cm-reveal shrink-0 rounded-full bg-primary px-3 py-1 web:hover:opacity-90',
        className
      )}>
      <Text className="text-caption font-semibold text-primary-foreground">{t('계속 듣기')}</Text>
    </Pressable>
  );
}
