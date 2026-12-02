import { SCENE_EMBED_ORIGIN, sceneEmbedUrl } from '@/features/film/lib/scene-clip';
import * as React from 'react';
import { Linking, Platform, View } from 'react-native';
import WebView from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

export interface SceneClipEmbedProps {
  videoId: string;
  startSec: number;
  /** 접근성 이름. 영상 제목 */
  title: string;
}

/** 안드로이드 WebView 의 YouTube 는 모바일 UA 면 임베드 재생을 자주 막는다 */
const ANDROID_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

function embedHtml(src: string, title: string): string {
  const safeTitle = title.replace(/[<>"&]/g, '');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{position:absolute;inset:0;width:100%;height:100%;border:0}</style>
</head><body><iframe src="${src}" title="${safeTitle}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>`;
}

/** 앱: YouTube 임베드 재생기. 펼칠 때 만들고 접으면 없앤다(소리가 남지 않게) */
export function SceneClipEmbed({ videoId, startSec, title }: SceneClipEmbedProps) {
  const html = React.useMemo(
    () => embedHtml(sceneEmbedUrl(videoId, startSec, true), title),
    [videoId, startSec, title]
  );
  // 임베드 안의 'YouTube에서 보기' 같은 링크는 앱 밖에서 연다
  const onShouldStartLoadWithRequest = (request: ShouldStartLoadRequest) => {
    if (request.isTopFrame === false) return true;
    if (request.url.startsWith(SCENE_EMBED_ORIGIN) || request.url.startsWith('about:')) return true;
    void Linking.openURL(request.url).catch(() => undefined);
    return false;
  };
  return (
    <View
      accessibilityLabel={title}
      className="w-full overflow-hidden rounded-lg bg-black"
      style={{ aspectRatio: 16 / 9 }}>
      <WebView
        source={{ html, baseUrl: SCENE_EMBED_ORIGIN }}
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo
        javaScriptEnabled
        bounces={false}
        scrollEnabled={false}
        userAgent={Platform.OS === 'android' ? ANDROID_DESKTOP_UA : undefined}
        style={{ backgroundColor: '#000000' }}
      />
    </View>
  );
}
