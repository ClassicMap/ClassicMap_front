import { NativeModule, requireOptionalNativeModule } from 'expo';

/** 카드를 누르면 여는 앱 주소(classicmap-front://now-playing)의 경로. app/+native-intent.tsx 가 라우터로 넘기지 않는다 */
export const NOW_PLAYING_LINK_PATH = 'now-playing';

/** 카드에 붙인 단추를 눌렀을 때 */
export interface NowPlayingActionEvent {
  action: 'save';
}

/** 「레퍼토리에 담기」 하트 단추. 담겼으면 채운 하트 */
export interface NowPlayingSaveButton {
  saved: boolean;
  /** 접근성·길게 누를 때 보이는 이름 */
  title: string;
}

type NowPlayingActionsEvents = {
  onAction: (event: NowPlayingActionEvent) => void;
};

declare class NowPlayingActionsNative extends NativeModule<NowPlayingActionsEvents> {
  configure(url: string | null, save: NowPlayingSaveButton | null): void;
}

/** 안드로이드만 있다(iOS 는 잠금 화면 카드에 링크·추가 단추를 붙일 공개 API 가 없다). 없으면 null */
const native = requireOptionalNativeModule<NowPlayingActionsNative>('NowPlayingActions');

export const nowPlayingActionsAvailable = native !== null;

/** 카드를 누르면 열 링크와 하트 단추를 정한다. null 이면 뺀다 */
export function configureNowPlayingActions(
  url: string | null,
  save: NowPlayingSaveButton | null
): void {
  native?.configure(url, save);
}

export function addNowPlayingActionListener(
  listener: (event: NowPlayingActionEvent) => void
): { remove(): void } | null {
  return native?.addListener('onAction', listener) ?? null;
}
