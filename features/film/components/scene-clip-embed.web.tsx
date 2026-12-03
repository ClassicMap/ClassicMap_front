import { sceneEmbedUrl } from '@/features/film/lib/scene-clip';
import * as React from 'react';
import { View } from 'react-native';

export interface SceneClipEmbedProps {
  videoId: string;
  startSec: number;
  /** 접근성 이름. 영상 제목 */
  title: string;
}

/** 웹: YouTube 임베드 재생기. 펼칠 때 만들고 접으면 없앤다(소리가 남지 않게) */
export function SceneClipEmbed({ videoId, startSec, title }: SceneClipEmbedProps) {
  // 펼친 버튼을 누른 직후라 브라우저가 자동 재생을 허락한다
  const src = React.useMemo(() => sceneEmbedUrl(videoId, startSec, true), [videoId, startSec]);
  return (
    <View className="w-full overflow-hidden rounded-lg bg-black" style={{ aspectRatio: 16 / 9 }}>
      {React.createElement('iframe', {
        src,
        title,
        allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
        allowFullScreen: true,
        referrerPolicy: 'strict-origin-when-cross-origin',
        style: { border: 0, width: '100%', height: '100%' },
      })}
    </View>
  );
}
