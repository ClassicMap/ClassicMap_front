import { useLocale } from '@/lib/i18n';
import React from 'react';
import { Animated, Image, ImageProps, Platform, View } from 'react-native';
import { getImageCandidates } from '@/lib/utils/image';

/** 앱: 처음 받은 그림이 툭 튀지 않고 짧게 서서히 나타나는 시간 */
const NATIVE_FADE_MS = 120;

/** 앱: 기억해 두는 최근 주소 수. 넘으면 가장 오래 안 본 주소부터 잊는다 */
const SHOWN_URL_LIMIT = 300;

/**
 * 앱: 최근에 보여 준 주소. 다시 그릴 때(스크롤로 돌아오거나 탭을 오갈 때) 자리 표시 없이 바로 보인다.
 * Map 의 넣은 순서를 최근 순서로 써서 오래된 것부터 지운다
 */
const shownUrls = new Map<string, true>();

function wasShown(url: string): boolean {
  if (!shownUrls.has(url)) return false;
  shownUrls.delete(url);
  shownUrls.set(url, true);
  return true;
}

function markShown(url: string) {
  shownUrls.delete(url);
  shownUrls.set(url, true);
  while (shownUrls.size > SHOWN_URL_LIMIT) {
    const oldest = shownUrls.keys().next().value;
    if (oldest === undefined) break;
    shownUrls.delete(oldest);
  }
}

interface OptimizedImageProps extends Omit<ImageProps, 'source'> {
  uri?: string | null;
  fallbackUri?: string;
  fallbackComponent?: React.ReactNode;
}

const OptimizedImageComponent = ({
  uri,
  fallbackUri,
  fallbackComponent,
  style,
  ...props
}: OptimizedImageProps) => {
  const { locale } = useLocale();
  // 앞에서부터 시도하고 실패하면 다음 주소로 (위키미디어 썸네일 → 원본 → fallbackUri)
  const candidates = React.useMemo(() => {
    const urls = getImageCandidates(uri);
    return fallbackUri ? [...urls, fallbackUri] : urls;
  }, [uri, fallbackUri, locale]);

  const [attempt, setAttempt] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [loadedUrl, setLoadedUrl] = React.useState<string>('');
  const imageUrl = candidates[attempt] ?? '';

  // 주소가 바뀌면 처음 후보부터 다시
  React.useEffect(() => {
    setAttempt(0);
  }, [candidates]);

  React.useEffect(() => {
    // 이미 불러온 주소면 로딩 표시를 건너뛴다
    setLoading(loadedUrl !== imageUrl);
  }, [imageUrl, loadedUrl]);

  if (!imageUrl) {
    if (fallbackComponent) {
      return <View style={style}>{fallbackComponent}</View>;
    }
    return <View style={style} />;
  }

  if (Platform.OS !== 'web') {
    return (
      <NativeFadeImage
        {...props}
        key={imageUrl}
        url={imageUrl}
        style={style}
        onFail={() => setAttempt((current) => current + 1)}
      />
    );
  }

  return (
    <View style={style}>
      {loading && (
        // 로딩 중에는 스피너 대신 표면색 자리만 둔다 (설계 문서 4.8)
        <View className="bg-surface-2" style={[style, { position: 'absolute', zIndex: 1 }]} />
      )}
      <Image
        {...props}
        source={{ uri: imageUrl }}
        // 웹은 다 받은 이미지가 툭 나타나지 않고 짧게 페이드인한다
        className="cm-img-fade"
        style={[style, { opacity: loading ? 0 : 1 }]}
        onLoad={() => {
          setLoading(false);
          setLoadedUrl(imageUrl);
        }}
        onError={() => setAttempt((current) => current + 1)}
      />
    </View>
  );
};

/**
 * 앱 그림: 처음 받는 그림은 표면색 자리 위로 짧게 서서히 나타나고, 이미 본 그림은 바로 보인다.
 * 주소마다 key 로 새로 그려서 상태가 주소를 따라간다
 */
function NativeFadeImage({
  url,
  style,
  onFail,
  ...props
}: Omit<ImageProps, 'source'> & { url: string; onFail: () => void }) {
  const [settled, setSettled] = React.useState(() => wasShown(url));
  // 처음 그릴 때 한 번만 만든다
  const [opacity] = React.useState(() => new Animated.Value(settled ? 1 : 0));
  return (
    <View style={style}>
      {!settled ? (
        // 그림 뒤에 깔아 두고 다 나타난 뒤에 걷는다 (설계 문서 4.8)
        <View className="bg-surface-2" style={[style, { position: 'absolute' }]} />
      ) : null}
      <Animated.Image
        {...props}
        source={{ uri: url }}
        // 안드로이드 기본 300ms 페이드를 끄고 위 움직임 하나만 쓴다
        fadeDuration={0}
        style={[style, { opacity }]}
        onLoad={() => {
          markShown(url);
          if (settled) return;
          Animated.timing(opacity, {
            toValue: 1,
            duration: NATIVE_FADE_MS,
            useNativeDriver: true,
          }).start(() => setSettled(true));
        }}
        onError={onFail}
      />
    </View>
  );
}

// Memoize component to prevent re-renders when props haven't changed
export const OptimizedImage = React.memo(OptimizedImageComponent, (prevProps, nextProps) => {
  return (
    prevProps.uri === nextProps.uri &&
    prevProps.fallbackUri === nextProps.fallbackUri &&
    prevProps.style === nextProps.style
  );
});

export function prefetchImages(uris: (string | null | undefined)[]): Promise<void[]> {
  const validUris = uris
    .map((uri) => getImageCandidates(uri)[0])
    .filter((uri): uri is string => !!uri);

  return Promise.all(
    validUris.map((uri) =>
      Image.prefetch(uri).then(
        () => undefined,
        () => undefined
      )
    )
  );
}
