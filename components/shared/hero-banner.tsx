import { HeroImage, type HeroImageLayout } from '@/components/shared/hero-image';
import { Icon } from '@/components/ui/icon';
import { Scrim } from '@/components/ui/scrim';
import { Text } from '@/components/ui/text';
import { useAppLandscape, useHeroMaxHeight } from '@/hooks/use-app-window';
import { useStackBackButtonVisible } from '@/hooks/use-back-button';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { ArrowLeftIcon, PauseIcon, PlayIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface HeroBannerProps {
  /** 초상·사진. 없으면 사진 없는 짧은 머리로 그린다 */
  image?: string | null;
  title: string;
  /** 이름 아래 줄 (시대·생몰년, 악기·국적 등). 좁은 화면에서는 두 줄까지 접는다 */
  meta?: readonly (string | null | undefined)[];
  wide: boolean;
  /** 좁은 화면에서 배너 위 왼쪽에 뜨는 뒤로 버튼. 앱은 밀어서 돌아갈 곳이 있으면 숨긴다 */
  onBack?: () => void;
  /** cover: 초상을 폭으로 깐다(작곡가), side: 사진을 오른쪽에 세우고 뒤는 흐리게(연주자) */
  imageLayout?: HeroImageLayout;
  /** cover 에서 얼굴이 오게 할 CSS object-position */
  focalPoint?: string;
  /** 가로로 놓인 앱에서 오른쪽에 세울 초상. 없으면 `image` 를 세운다 */
  portrait?: string | null;
}

/**
 * 작곡가·아티스트 화면 머리 (스포티파이 아티스트 화면 꼴). 초상을 화면 폭 배너로 깔고
 * 아래쪽을 어둡게 눌러 그 위 왼쪽 아래에 이름을 크게 쓴다. 본문 좌우 여백을 뚫고 가장자리까지 채운다.
 */
export function HeroBanner({
  image,
  title,
  meta = [],
  wide,
  onBack,
  imageLayout = 'cover',
  focalPoint,
  portrait,
}: HeroBannerProps) {
  useLocale();
  const showBack = useStackBackButtonVisible();
  const [width, setWidth] = React.useState(0);
  const insets = useSafeAreaInsets();
  const hasImage = Boolean(image);
  // 가로로 놓인 앱은 창 높이에 맞춰 줄인다(가로 폰에서 배너가 화면을 다 덮었다)
  const maxHeight = useHeroMaxHeight() ?? Infinity;
  const height = Math.min(wide ? (hasImage ? 380 : 240) : hasImage ? 340 : 230, maxHeight);
  // 넓고 낮아진 칸에 초상을 폭으로 깔면 이마만 남아서, 가로로 놓인 앱은 사진을 오른쪽에 세운다.
  // 가로 배너 그림을 정사각으로 자르면 눈만 크게 남으니 초상이 있으면 초상을 세운다
  const landscape = useAppLandscape();
  const layout = landscape ? 'side' : imageLayout;
  const shown = landscape ? (portrait ?? image) : image;
  const metaLine = meta.filter((part): part is string => Boolean(part)).join(' · ');

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      className={cn('relative overflow-hidden bg-surface-2', wide ? '-mx-7' : '-mx-4')}
      style={{ height }}>
      {shown ? (
        <HeroImage
          uri={shown}
          width={width}
          height={height}
          layout={layout}
          focalPoint={focalPoint}
        />
      ) : null}
      {hasImage ? (
        <>
          <Scrim from="bottom" opacity={0.86} extent={72} />
          <Scrim from="top" opacity={0.3} extent={26} />
        </>
      ) : null}
      {onBack && showBack ? (
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t('뒤로')}
          className="absolute left-4 size-10 items-center justify-center rounded-full bg-black/40"
          style={{ top: insets.top + 10 }}>
          <Icon as={ArrowLeftIcon} size={20} className="text-white" />
        </Pressable>
      ) : null}
      <View className={cn('absolute inset-x-0 bottom-0', wide ? 'px-7 pb-7' : 'px-4 pb-5')}>
        <Text
          numberOfLines={2}
          className={cn(
            'font-black tracking-tight',
            hasImage ? 'text-white' : 'text-foreground',
            // 줄 높이가 글자 크기의 1.2배보다 작으면 줄 수 제한(overflow hidden)에 g·y 아래 획이 잘린다
            wide ? 'text-[84px] leading-[102px]' : 'text-[40px] leading-[49px]'
          )}>
          {title}
        </Text>
        {metaLine ? (
          <Text
            variant="bodySm"
            numberOfLines={2}
            className={cn(
              'mt-2.5 font-medium',
              hasImage ? 'text-white/80' : 'text-foreground-muted'
            )}>
            {metaLine}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * 배너 아래 큰 재생 버튼 (스포티파이 머리 재생). 누르면 그 자리에서 바로 튼다.
 * 이 화면의 곡이 나오는 중이면 일시정지 버튼이 된다
 */
export function HeroPlayButton({
  label,
  onPress,
  busy = false,
  playing = false,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  playing?: boolean;
}) {
  useLocale();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={playing ? t('일시정지') : label}
      className={cn(
        'size-14 items-center justify-center rounded-full bg-primary web:shadow-lg web:shadow-black/40 web:transition-transform web:duration-fast web:hover:scale-105 web:active:scale-95',
        busy && 'opacity-60'
      )}>
      <Icon
        as={playing ? PauseIcon : PlayIcon}
        size={22}
        className={cn('fill-primary-foreground text-primary-foreground', !playing && 'ml-0.5')}
      />
    </Pressable>
  );
}
