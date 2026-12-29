import { HeroImage, type HeroImageLayout } from '@/components/shared/hero-image';
import { Icon } from '@/components/ui/icon';
import { Scrim } from '@/components/ui/scrim';
import { Text } from '@/components/ui/text';
import { useAppLandscape, useHeroMaxHeight } from '@/hooks/use-app-window';
import { useStackBackButtonVisible } from '@/hooks/use-back-button';
import { t, useLocale } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { THEME } from '@/lib/theme';
import { PlayGlyph } from '@/components/shared/icons/play-glyph';
import { useColorScheme } from 'nativewind';
import { ArrowLeftIcon, type LucideIcon, PauseIcon } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';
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
  /** cover: 사진을 폭으로 깐다, side: 사진을 오른쪽에 세우고 뒤는 흐리게 */
  imageLayout?: HeroImageLayout;
  /** cover 에서 얼굴이 오게 할 CSS object-position */
  focalPoint?: string;
  /** 가로로 놓인 앱에서 오른쪽에 세울 초상. 없으면 `image` 를 세운다 */
  portrait?: string | null;
  /** 이름 아래, 사진이 바탕색으로 녹아드는 자리에 놓을 것(단추 줄·수상 배지) */
  children?: React.ReactNode;
}

/** 넓은 화면: 이름 칸 높이와 그 아래로 이어지는 사진 높이(캔버스 Artist·Composer 보드) */
const WIDE_NAME_HEIGHT = 380;
const WIDE_IMAGE_HEIGHT = 620;
/** 좁은 화면: 사진 높이. 이름은 사진 아래쪽에 28px 걸쳐 놓는다(ArtistPhone·ComposerPhone 보드) */
const NARROW_IMAGE_HEIGHT = 300;
const NARROW_NAME_OVERLAP = 28;

/** 위(0)에서 아래(1)로 바탕색이 짙어지는 단계. 아래 끝은 바탕색과 같아 본문으로 이어진다 */
const WIDE_FADE = [
  { offset: 0, opacity: 0.05 },
  { offset: 0.3, opacity: 0.15 },
  { offset: 0.52, opacity: 0.6 },
  { offset: 0.72, opacity: 0.88 },
  { offset: 1, opacity: 1 },
] as const;
const NARROW_FADE = [
  { offset: 0, opacity: 0 },
  { offset: 0.5, opacity: 0 },
  { offset: 1, opacity: 1 },
] as const;

/**
 * 작곡가·아티스트 화면 머리 (스포티파이 아티스트 화면 꼴). 사진을 화면 폭으로 깔고 아래로 갈수록
 * 화면 바탕색으로 녹여, 그 위에 큰 이름·한 줄 정보와 단추 줄(children)을 놓는다.
 * 본문 좌우 여백을 뚫고 가장자리까지 채운다.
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
  children,
}: HeroBannerProps) {
  useLocale();
  const showBack = useStackBackButtonVisible();
  const [width, setWidth] = React.useState(0);
  const insets = useSafeAreaInsets();
  const { colorScheme } = useColorScheme();
  const scheme = colorScheme === 'dark' ? 'dark' : 'light';
  // 화면 바탕: 웹은 surface-1, 앱은 background (상세 화면 바깥 칸과 같다)
  const fade = THEME[scheme][Platform.OS === 'web' ? 'surface1' : 'background'];
  const hasImage = Boolean(image);
  // 가로로 놓인 앱은 창 높이에 맞춰 줄인다(가로 폰에서 배너가 화면을 다 덮었다)
  const maxHeight = useHeroMaxHeight() ?? Infinity;
  const imageHeight = Math.min(wide ? WIDE_IMAGE_HEIGHT : NARROW_IMAGE_HEIGHT, maxHeight);
  // 넓고 낮아진 칸에 초상을 폭으로 깔면 이마만 남아서, 가로로 놓인 앱은 사진을 오른쪽에 세운다.
  // 가로 배너 그림을 정사각으로 자르면 눈만 크게 남으니 초상이 있으면 초상을 세운다
  const landscape = useAppLandscape();
  const layout = landscape ? 'side' : imageLayout;
  const shown = landscape ? (portrait ?? image) : image;
  const metaLine = meta.filter((part): part is string => Boolean(part)).join(' · ');
  const nameBlockStyle = wide
    ? { minHeight: Math.min(hasImage ? WIDE_NAME_HEIGHT : 240, maxHeight) }
    : {
        paddingTop: hasImage
          ? Math.max(imageHeight - NARROW_NAME_OVERLAP, insets.top + 64)
          : insets.top + 72,
      };

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      className={cn('relative', wide ? '-mx-7 px-7' : '-mx-4 px-4')}>
      {shown ? (
        <View
          pointerEvents="none"
          className="absolute inset-x-0 top-0 overflow-hidden"
          style={{ height: imageHeight }}>
          {/* 돌리면 배너와 초상이 바뀐다. 앞 그림에서 실패한 후보 순번이 남지 않게 새로 만든다 */}
          <HeroImage
            key={shown}
            uri={shown}
            width={width}
            height={imageHeight}
            layout={layout}
            focalPoint={focalPoint}
          />
          <Scrim from="bottom" color={fade} stops={wide ? WIDE_FADE : NARROW_FADE} />
          {wide ? <Scrim from="left" color={fade} opacity={0.55} extent={45} /> : null}
          {/* 앱 상태 표시줄 글자가 밝은 사진 위에서도 읽히게 */}
          {wide ? null : <Scrim from="top" opacity={0.3} extent={26} />}
        </View>
      ) : null}
      {onBack && showBack ? (
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t('뒤로')}
          className="absolute left-4 z-raised size-11 items-center justify-center rounded-full bg-black/50"
          style={{ top: insets.top + 8 }}>
          <Icon as={ArrowLeftIcon} size={20} className="text-white" />
        </Pressable>
      ) : null}
      <View className={cn(wide && 'justify-end pb-7')} style={nameBlockStyle}>
        <Text
          numberOfLines={2}
          className={cn(
            'text-foreground',
            // 줄 높이가 글자 크기의 1.2배보다 작으면 줄 수 제한(overflow hidden)에 g·y 아래 획이 잘린다
            wide
              ? 'text-[84px] font-black leading-[102px] tracking-tight'
              : 'text-[32px] font-extrabold leading-[39px] tracking-tight'
          )}>
          {title}
        </Text>
        {metaLine ? (
          <Text
            numberOfLines={2}
            className={cn(
              'font-medium text-foreground-muted',
              wide ? 'mt-2.5 text-body-sm' : 'mt-1.5 text-label'
            )}>
            {metaLine}
          </Text>
        ) : null}
      </View>
      {children ? <View className={wide ? 'mt-0' : 'mt-4'}>{children}</View> : null}
    </View>
  );
}

/**
 * 머리 단추 줄의 흰 원 재생(44, 삼각형 16). 누르면 그 자리에서 바로 튼다.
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
        'size-11 items-center justify-center rounded-full bg-foreground web:shadow-md web:shadow-black/40 web:transition-transform web:duration-fast web:hover:scale-105 web:active:scale-95',
        busy && 'opacity-60'
      )}>
      {playing ? (
        <Icon as={PauseIcon} size={18} className="fill-background text-background" />
      ) : (
        <PlayGlyph size={16} className="text-background" />
      )}
    </Pressable>
  );
}

/** 머리 단추 줄의 테두리 없는 아이콘 단추(섞어 재생 등). 누르는 곳은 44 */
export function HeroIconButton({
  icon,
  label,
  onPress,
  disabled = false,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  useLocale();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={cn(
        'native:active:bg-surface-2 size-11 items-center justify-center rounded-full web:transition-colors web:duration-fast web:hover:bg-surface-2',
        disabled && 'opacity-40'
      )}>
      <Icon as={icon} size={22} className="text-foreground" />
    </Pressable>
  );
}
