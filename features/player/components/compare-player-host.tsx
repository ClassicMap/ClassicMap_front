import { ClipPlayerHost } from '@/features/player/components/clip-player-host';
import { YoutubePlayerHost } from '@/features/player/components/youtube-player-host';
import { useNativeVideoMode } from '@/lib/player/native-video-mode';
import * as React from 'react';

/**
 * 네이티브 비교 영상. 기본은 우리 클립(expo-video), 설정으로 되돌리면 YouTube 임베드.
 * 이번 실행의 방식을 읽기 전에는 아무것도 그리지 않는다. 웹 구현은 compare-player-host.web.tsx
 */
export function ComparePlayerHost() {
  const mode = useNativeVideoMode();
  if (mode === 'clip') return <ClipPlayerHost />;
  if (mode === 'youtube') return <YoutubePlayerHost />;
  return null;
}
