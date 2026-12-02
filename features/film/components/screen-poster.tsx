import { OptimizedImage } from '@/components/shared/optimized-image';
import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import { tmdbImageUrl, tmdbPosterSize } from '@/features/film/lib/tmdb';
import * as React from 'react';
import { View } from 'react-native';

/** 포스터 칸은 2:3. TMDB 포스터가 이 비율이다. 세로 ÷ 가로 */
export const POSTER_ASPECT = 3 / 2;

interface ScreenPosterProps {
  title: string;
  /** TMDB 포스터 파일 경로 */
  posterPath: string | null;
  width: number;
}

/**
 * 포스터 칸. TMDB 포스터를 자르거나 늘이지 않고 칸 안에 맞춰 넣는다(약관상 변형 금지).
 * 포스터가 없거나 받지 못하면 제목을 적은 카드로 대신한다. 포스터가 없는 작품은 서버가 목록에서 빼서 드물다
 */
export function ScreenPoster({ title, posterPath, width }: ScreenPosterProps) {
  useLocale();
  const height = Math.round(width * POSTER_ASPECT);
  const radius = Math.max(4, Math.round(width * 0.05));
  const slate = <PosterSlate title={title} width={width} height={height} radius={radius} />;
  const uri = tmdbImageUrl(posterPath, tmdbPosterSize(width));
  if (!uri) return slate;
  return (
    <View
      style={{ width, height, borderRadius: radius, overflow: 'hidden' }}
      className="bg-surface-3">
      <OptimizedImage
        uri={uri}
        fallbackComponent={slate}
        resizeMode="contain"
        accessibilityLabel={t('{title} 포스터', { title })}
        style={{ width, height }}
      />
    </View>
  );
}

function PosterSlate({
  title,
  width,
  height,
  radius,
}: {
  title: string;
  width: number;
  height: number;
  radius: number;
}) {
  useLocale();
  const small = width < 70;
  return (
    <View
      accessibilityLabel={title}
      className="justify-end overflow-hidden border border-border bg-surface-2"
      style={{ width, height, borderRadius: radius, padding: small ? 4 : 8 }}>
      <Text
        numberOfLines={small ? 3 : 4}
        className="font-bold text-foreground"
        style={{
          fontSize: small ? 9 : Math.min(18, Math.max(11, width / 8)),
          lineHeight: small ? 11 : undefined,
        }}>
        {title}
      </Text>
    </View>
  );
}
