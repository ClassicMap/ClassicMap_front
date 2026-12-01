import type { FocusMedia } from '@/features/compare/lib/focus-media';

export interface FocusClipVideoProps {
  clipUrl: string;
  /** 엔진이 쓸 손잡이. 사라질 때 null */
  onMedia: (media: FocusMedia | null) => void;
  /** 처음 재생할 수 있게 됐다 (<video> 의 loadedmetadata) */
  onLoadedMetadata: (media: FocusMedia) => void;
  /** 소리가 나기 시작했다 (<video> 의 playing) */
  onPlaying: (media: FocusMedia) => void;
  onPlay: () => void;
  onPause: () => void;
  onEnded: () => void;
  onError: () => void;
}
