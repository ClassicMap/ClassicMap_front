import type { NavigationState } from 'expo-router/react-navigation';
import { type Href, router } from 'expo-router';
import { Platform } from 'react-native';
import { prefetchTarget, prefetchTargetFromHref } from '@/lib/navigation/prefetch';
import { queryClient } from '@/lib/query/client';

/**
 * 앱 안 이동은 여기 한곳을 지난다 (#82).
 *
 * 앱(네이티브)은 루트 스택에 탭 묶음 `(tabs)` 이 하나만 있어야 한다. 루트 화면(작곡가·아티스트 …)에서
 * 탭 주소로 push·replace 하면 탭 묶음이 하나 더 쌓이고, 밀기·시스템 뒤로가 엉뚱한 탭으로 나간다.
 * - 탭 주소로 갈 때는 루트 스택을 탭 묶음까지 비우고(`dismissAll`) 그 탭으로 옮긴다(`navigate`).
 * - 비교 단계(작곡가·장르·작품·1:1)는 탭이 아니라 루트 스택 화면 `/compare-step` 으로 쌓는다.
 * - 그 밖의 화면은 그대로 쌓는다.
 *
 * 웹은 브라우저 기록이 뒤로를 맡고 주소가 그대로 공유되므로 예전처럼 부른다(`/compare?…` 유지).
 */

/** 하단 탭 화면 주소 */
const TAB_PATHS: ReadonlySet<string> = new Set([
  '/home',
  '/search',
  '/compare',
  '/concerts',
  '/library',
]);

/** 이 값 중 하나라도 있으면 비교 탭 첫 화면이 아니라 그다음 단계다 */
const COMPARE_STEP_PARAMS = ['composerId', 'pieceId', 'genre', 'focus'] as const;

/** 앱에서 비교 단계를 여는 루트 스택 화면 */
export const COMPARE_STEP_PATH = '/compare-step';

export type WebMethod = 'push' | 'replace' | 'navigate';

function splitHref(href: string): { pathname: string; query: string } {
  const index = href.search(/[?#]/);
  if (index < 0) return { pathname: href, query: '' };
  return { pathname: href.slice(0, index), query: href.slice(index + 1).split('#')[0] };
}

function hasCompareStep(query: string): boolean {
  const params = new URLSearchParams(query);
  return COMPARE_STEP_PARAMS.some((key) => (params.get(key) ?? '') !== '');
}

/** 앱에서 실제로 여는 주소. 단계가 있는 `/compare?…` 는 `/compare-step?…` 이다. 웹은 그대로 */
export function appHref(href: string): string {
  if (Platform.OS === 'web') return href;
  const { pathname, query } = splitHref(href);
  if (pathname === '/compare' && hasCompareStep(query)) return `${COMPARE_STEP_PATH}?${query}`;
  return href;
}

/**
 * 앱으로 들어오는 링크(`classicmap-front://compare?pieceId=…`)도 비교 단계면 `/compare-step` 으로 연다.
 * 그대로 두면 비교 탭이 단계를 그리지 못하고 카탈로그만 보인다
 */
export function appLinkPath(path: string): string {
  const match = /^(.*(?:^|\/))compare\?(.*)$/.exec(path);
  if (!match || !hasCompareStep(match[2])) return path;
  return `${match[1]}${COMPARE_STEP_PATH.slice(1)}?${match[2]}`;
}

/** 네비게이션 컨테이너에서 쓰는 부분만 */
interface NavigationContainerLike {
  isReady(): boolean;
  getRootState(): NavigationState;
}

let navigationRef: NavigationContainerLike | null = null;

/** 루트 레이아웃이 네비게이션 컨테이너를 알려 준다. 지금 루트 스택에 화면이 몇 개인지 읽는 데 쓴다 */
export function setNavigationRef(ref: NavigationContainerLike): void {
  navigationRef = ref;
}

/**
 * 루트 스택에 탭 묶음 말고 다른 화면이 쌓여 있는가. `router.canDismiss()` 는 라우터가 따로 들고 있는
 * 상태를 읽어서, 링크로 앱을 다시 열었을 때처럼 실제와 어긋날 때가 있었다. 컨테이너의 지금 상태를 읽는다
 */
function rootStackHasScreensAbove(): boolean {
  if (!navigationRef?.isReady()) return router.canDismiss();
  let state: NavigationState | undefined = navigationRef.getRootState();
  // expo-router 는 루트 레이아웃을 `__root` 한 겹으로 감싼다
  if (state?.routes.length === 1 && state.routes[0].name === '__root') {
    state = state.routes[0].state as NavigationState | undefined;
  }
  return (state?.routes.length ?? 0) > 1;
}

/**
 * 앱: 루트 스택을 탭 묶음까지 비우고 그 탭으로 옮긴다. 탭 묶음이 쌓이지 않는다.
 * 루트 화면 위면 `dismissTo` 가 루트 스택에서 탭 묶음까지 꺼내고 그 탭을 고른다. `dismissAll` 은
 * 가장 안쪽 스택이 받아서(가입 단계처럼 루트 아래 스택이 또 있으면) 루트가 비지 않았다.
 * 탭 화면 위면 꺼낼 스택이 없으니 탭만 옮긴다(탭 네비게이터는 dismissTo 를 받지 않는다)
 */
function goTab(href: string): void {
  if (rootStackHasScreensAbove()) router.dismissTo(href as Href);
  else router.navigate(href as Href);
}

/**
 * 화면을 연다. 앱은 탭 주소면 그 탭으로 옮기고(쌓지 않음), 나머지는 루트 스택에 쌓는다.
 * 웹은 `web` 으로 고른 방법(기본 push)을 그대로 쓴다.
 */
/**
 * 웹: 전환이 새 화면을 한두 프레임 늦게 그리므로, 이동을 부르는 순간 다음 화면의 첫 데이터 요청을 먼저 띄운다.
 * 화면이 같은 쿼리를 쓰므로 그사이 받은 응답을 그대로 이어받는다
 */
function prefetchHref(href: string): void {
  try {
    const target = prefetchTargetFromHref(href);
    if (target) void prefetchTarget(queryClient, target);
  } catch {
    // 주소를 못 읽으면 화면이 스스로 부른다
  }
}

export function go(href: string, options: { web?: WebMethod } = {}): void {
  if (Platform.OS === 'web') {
    prefetchHref(href);
    const method = options.web ?? 'push';
    router[method](href as Href);
    return;
  }
  const target = appHref(href);
  if (TAB_PATHS.has(splitHref(target).pathname)) {
    goTab(target);
    return;
  }
  router.push(target as Href);
}

/**
 * 비교 주소로 간다. 앱에서 지금 화면이 같은 작품의 비교 단계(`/compare-step`)면 한 겹 더 쌓지 않고 바꿔 끼운다
 * (작품 비교 화면 위 앨범 창에서 그 작품 구간을 누를 때). 웹과 다른 화면에서는 `go` 그대로다
 */
export function goCompare(href: string, here: { pathname: string; pieceId?: string }): void {
  if (Platform.OS !== 'web' && here.pathname === COMPARE_STEP_PATH) {
    const target = new URLSearchParams(splitHref(href).query).get('pieceId');
    if (target && target === here.pieceId) {
      router.replace(appHref(href) as Href);
      return;
    }
  }
  go(href);
}

/** 뒤에 화면이 있으면 돌아가고, 없으면 `fallback` 을 연다(탭 주소면 탭 묶음을 쌓지 않는다) */
export function goBackOr(fallback: string, options: { web?: WebMethod } = {}): void {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  go(fallback, options);
}
