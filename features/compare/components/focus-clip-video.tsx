import { ClipMedia } from '@/features/compare/lib/focus-media';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as React from 'react';
import { StyleSheet } from 'react-native';

import type { FocusClipVideoProps } from './focus-clip-video.types';

/**
 * 1:1 비교 한쪽 영상 (앱). 이 연주의 클립을 자기 플레이어로 틀고, 엔진에는 <video> 와 같은 모양의
 * 손잡이(`FocusMedia`)를 넘긴다. 영상 화면은 누름을 받지 않는다(누름은 감싼 카드가 받는다).
 * 웹은 <video> 를 바로 쓰므로 focus-clip-video.web.tsx 는 비어 있다.
 */
export function FocusClipVideo({
  clipUrl,
  onMedia,
  onLoadedMetadata,
  onPlaying,
  onPlay,
  onPause,
  onEnded,
  onError,
}: FocusClipVideoProps) {
  const player = useVideoPlayer({ uri: clipUrl }, (created) => {
    created.timeUpdateEventInterval = 0;
    created.keepScreenOnWhilePlaying = true;
  });
  const media = React.useMemo(() => new ClipMedia(player), [player]);
  const loaded = React.useRef(false);

  React.useEffect(() => {
    loaded.current = false;
    onMedia(media);
    return () => onMedia(null);
    // 플레이어가 바뀔 때만 넘긴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media]);

  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'error') {
      media.markFailed();
      onError();
    }
    if (status !== 'readyToPlay' || loaded.current) return;
    loaded.current = true;
    onLoadedMetadata(media);
  });

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    media.syncPlaying(isPlaying);
    if (isPlaying) {
      onPlay();
      onPlaying(media);
    } else {
      onPause();
    }
  });

  useEventListener(player, 'playToEnd', () => {
    media.markEnded();
    onEnded();
  });

  return (
    <VideoView
      player={player}
      nativeControls={false}
      contentFit="contain"
      surfaceType="textureView"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    />
  );
}
