import { NativeModule, requireOptionalNativeModule } from 'expo';

/** 카드를 누르면 여는 앱 주소(classicmap-front://now-playing)의 경로. app/+native-intent.tsx 가 라우터로 넘기지 않는다 */
export const NOW_PLAYING_LINK_PATH = 'now-playing';

/** 카드를 눌렀거나(open) 카드에 붙인 하트를 눌렀을 때(save, 단추가 가리키던 연주(작품, 원본)와 함께) */
export type NowPlayingActionEvent =
  | { action: 'open' }
  | { action: 'save'; pieceId: number; sourceId: number };

/** 「레퍼토리에 담기」 하트 단추. 담겼으면 채운 하트 */
export interface NowPlayingSaveButton {
  saved: boolean;
  /** 접근성·길게 누를 때 보이는 이름 */
  title: string;
  /** 단추가 가리키는 연주(작품, 원본 영상). 누르면 그대로 돌아온다 */
  pieceId: number;
  sourceId: number;
}

type NowPlayingActionsEvents = {
  onAction: (event: NowPlayingActionEvent) => void;
};

declare class NowPlayingActionsNative extends NativeModule<NowPlayingActionsEvents> {
  configure(url: string | null, save: NowPlayingSaveButton | null): void;
  consumePendingOpen(): boolean;
}

/**
 * 안드로이드만 있다. iOS 는 카드 누름에 화면을 정하는 API 가 없고, 추가 단추는 iOS 27 Now Playing 프레임워크
 * (MediaCommand.feedback)로만 가능해 보여 expo-video 와 함께 쓸 방법을 따로 정해야 한다. 없으면 null
 */
const native = requireOptionalNativeModule<NowPlayingActionsNative>('NowPlayingActions');

export const nowPlayingActionsAvailable = native !== null;

/** 카드를 누르면 열 링크와 하트 단추를 정한다. null 이면 뺀다 */
export function configureNowPlayingActions(
  url: string | null,
  save: NowPlayingSaveButton | null
): void {
  native?.configure(url, save);
}

/** 카드를 눌러 앱이 열렸는데 아직 처리하지 않았으면 true 를 한 번 돌려준다 */
export function consumePendingNowPlayingOpen(): boolean {
  return native?.consumePendingOpen() ?? false;
}

export function addNowPlayingActionListener(
  listener: (event: NowPlayingActionEvent) => void
): { remove(): void } | null {
  return native?.addListener('onAction', listener) ?? null;
}
