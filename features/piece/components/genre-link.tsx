import { Text } from '@/components/ui/text';
import { genreStyle } from '@/lib/design/genre-palette';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import * as React from 'react';
import { Pressable } from 'react-native';
import { go } from '@/lib/navigation/go';

/** 장르 이름. 누르면 그 장르 작품 모아 보기로 간다. 장르를 모르면 아무것도 그리지 않는다 */
export function GenreLink({ genre, className }: { genre?: string | null; className?: string }) {
  useLocale();
  const style = genreStyle(genre);
  if (!style) return null;
  return (
    <Pressable
      onPress={() => go(`/compare?genre=${style.key}`)}
      accessibilityRole="link"
      accessibilityLabel={t('{label} 작품 모아 보기', { label: t(style.label) })}
      hitSlop={6}
      // 글줄 높이는 그대로 두고 누르는 칸만 44 로(위아래 13 씩 넓히고 그만큼 되돌린다)
      className={cn('group -my-[13px] self-start py-[13px]', className)}>
      <Text className="text-label font-semibold text-foreground-muted web:underline-offset-4 web:group-hover:text-foreground web:group-hover:underline">
        {t(style.label)}
      </Text>
    </Pressable>
  );
}
