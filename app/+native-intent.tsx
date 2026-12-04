import { NOW_PLAYING_LINK_PATH } from '@/modules/now-playing-actions/src/now-playing-actions';
import { appLinkPath } from '@/lib/navigation/go';

/**
 * 앱으로 들어오는 링크를 라우터가 받기 전에 고친다.
 * 소셜 로그인에서 돌아오는 링크(classicmap-front://sso-callback?…, features/auth/components/social-connections.tsx)는
 * expo-web-browser 가 받아 로그인을 끝낸다. 빈 경로를 돌려주면 라우터가 화면을 옮기지 않는다.
 * 비교 단계 링크(`/compare?pieceId=…`)는 앱의 비교 단계 화면으로 연다 (#82)
 * 재생 카드를 눌러 온 링크(classicmap-front://now-playing)는 NowPlayingActions 가 받아 지금 곡 화면을 연다
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  if (path.includes('sso-callback')) return '';
  if (path.includes(NOW_PLAYING_LINK_PATH)) return '';
  return appLinkPath(path);
}
