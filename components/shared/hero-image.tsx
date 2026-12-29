import { useLocale } from '@/lib/i18n';
import { Scrim } from '@/components/ui/scrim';
import { coverSize, focalOffset, SIDE_FOCAL_POINT } from '@/lib/utils/cover-frame';
import { getHeroImageCandidates } from '@/lib/utils/image';
import * as React from 'react';
import { Image, type ImageLoadEvent, View } from 'react-native';

export type HeroImageLayout = 'cover' | 'side';

/**
 * 배너 그림 (네이티브). cover 는 폭에 맞춘 키 큰 그림을 위쪽(얼굴)이 보이게 깔고,
 * side 는 같은 사진을 흐리게 뒤에 깔고 오른쪽에 정사각으로 세운다. 웹 구현은 hero-image.web.tsx
 */
export function HeroImage({
  uri,
  width,
  height,
  layout = 'cover',
  focalPoint = '50% 22%',
}: {
  uri: string;
  width: number;
  height: number;
  layout?: HeroImageLayout;
  /** 웹 object-position 과 같은 'x% y%' */
  focalPoint?: string;
}) {
  const { locale } = useLocale();
  const candidates = React.useMemo(() => getHeroImageCandidates(uri), [uri, locale]);
  const [attempt, setAttempt] = React.useState(0);
  // 받은 크기는 어느 그림 것인지 주소와 함께 둔다. 그림이 바뀌면 저절로 아직 안 받은 것이 된다
  const [received, setReceived] = React.useState<{
    src: string;
    width: number;
    height: number;
  } | null>(null);
  const src = candidates[attempt];
  if (!src || width <= 0) return null;
  const loaded = received?.src === src;
  const natural = loaded && received.width > 0 && received.height > 0 ? received : null;
  const onError = () => setAttempt((current) => current + 1);
  const onLoad = (event: ImageLoadEvent) => {
    const { width: naturalWidth, height: naturalHeight } = event.nativeEvent.source;
    setReceived({ src, width: naturalWidth, height: naturalHeight });
  };

  if (layout === 'side') {
    const side = Math.min(height, width);
    const box = { width: side, height: side };
    const drawn = natural ? coverSize(natural, box) : box;
    return (
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'hidden' }}>
        <Image
          source={{ uri: src }}
          blurRadius={40}
          resizeMode="cover"
          style={{ position: 'absolute', width, height, opacity: 0.55 }}
        />
        <View
          style={{
            position: 'absolute',
            right: 0,
            top: 0,
            width: side,
            height: side,
            overflow: 'hidden',
          }}>
          {/* 그림 크기를 알아야 자리가 정해지므로, 다 받은 뒤에 보여 준다(자리가 튀지 않게) */}
          <Image
            source={{ uri: src }}
            resizeMode="cover"
            onError={onError}
            onLoad={onLoad}
            style={{
              position: 'absolute',
              ...focalOffset(drawn, box, SIDE_FOCAL_POINT),
              ...drawn,
              opacity: loaded ? 1 : 0,
            }}
          />
          <Scrim from="left" color="#000" opacity={0.85} extent={45} />
        </View>
      </View>
    );
  }

  // 그림 크기를 받기 전에는 폭에 맞춘 키 큰 칸에 깔아 둔다
  const box = { width, height };
  const drawn = natural
    ? coverSize(natural, box)
    : { width, height: Math.max(height, width * 1.1) };
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'hidden' }}>
      <Image
        source={{ uri: src }}
        resizeMode="cover"
        onError={onError}
        onLoad={onLoad}
        style={{ position: 'absolute', ...focalOffset(drawn, box, focalPoint), ...drawn }}
      />
    </View>
  );
}
