import { EntityThumb } from '@/components/shared/entity-thumb';
import { ScrollView } from '@/components/ui/scroll-view';
import { Text } from '@/components/ui/text';
import { t, useLocale } from '@/lib/i18n';
import { usePiecesByYear } from '@/lib/query/hooks/use-pieces';
import { cn } from '@/lib/utils';
import type { Composer, PieceSearchResult } from '@/types/models';
import { type Href, useRouter } from 'expo-router';
import * as React from 'react';
import { Pressable, View } from 'react-native';

/**
 * 고른 해에 쓴 작품 칩 줄: 얼굴 · 작곡가 · 작품 제목. 누르면 그 작품 화면(비교)으로 간다.
 * 작곡가 이름과 얼굴은 타임라인 줄과 같게 보이려고 줄에 쓰는 작곡가 정보를 먼저 쓴다.
 * 그해 작품이 없으면 줄을 그리지 않는다
 */
export function YearWorks({
  year,
  composers,
  wide,
  className,
}: {
  year: number;
  composers: ReadonlyMap<number, Composer>;
  wide: boolean;
  className?: string;
}) {
  useLocale();
  const router = useRouter();
  const query = usePiecesByYear(year);
  const pieces = query.data ?? [];
  if (pieces.length === 0) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={t('timeline::{year}년에 쓴 작품', { year })}
      className={cn(wide ? '-mx-10' : '-mx-5', className)}
      contentContainerClassName={cn('gap-2', wide ? 'px-10' : 'px-5')}>
      {pieces.map((piece) => (
        <WorkChip
          key={piece.id}
          piece={piece}
          composer={composers.get(piece.composerId)}
          wide={wide}
          onPress={() =>
            router.push(`/compare?composerId=${piece.composerId}&pieceId=${piece.id}` as Href)
          }
        />
      ))}
    </ScrollView>
  );
}

function WorkChip({
  piece,
  composer,
  wide,
  onPress,
}: {
  piece: PieceSearchResult;
  composer: Composer | undefined;
  wide: boolean;
  onPress: () => void;
}) {
  const name = composer?.name ?? piece.composerName;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`${name}, ${piece.title}`}
      className={cn(
        'max-w-[360px] flex-row items-center gap-2 rounded-full bg-surface-2 pl-1 pr-3 active:bg-surface-3 web:hover:bg-surface-3',
        // 손가락 화면은 누르는 높이 44
        wide ? 'h-[34px]' : 'h-11'
      )}>
      <EntityThumb
        name={name}
        image={composer?.avatarUrl ?? piece.composerAvatarUrl}
        shape="circle"
        size={wide ? 26 : 34}
      />
      <Text numberOfLines={1} className="shrink-0 text-label font-semibold text-foreground">
        {name}
      </Text>
      <View className="min-w-0 shrink">
        <Text numberOfLines={1} className="text-label text-foreground-muted">
          {piece.title}
        </Text>
      </View>
    </Pressable>
  );
}
