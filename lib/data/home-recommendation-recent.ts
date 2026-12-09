/**
 * 홈 추천 키에 싣는 최근 본 작품.
 *
 * 게스트 추천 키에 최근 본 작품이 들어가서, 작품을 보고 홈으로 돌아올 때마다 키가 바뀌고
 * 「취향 비교」 같은 선반 곡이 바뀌었다. 처음 정한 목록을 앱이 켜져 있는 동안 그대로 쓰고,
 * 당겨서 새로고침할 때만 지금 목록으로 다시 정한다. 앱을 다시 켜면 모듈이 새로 읽혀 다시 정한다.
 * 홈과 자동 재생(AutoplayTasteFeed)이 같은 키를 쓰도록 컴포넌트가 아니라 모듈에 둔다.
 */

const RECENT_DAYS = 7;

export interface RecentView {
  pieceId: number;
  viewedAt: number;
}

/** 추천에 실을 최근 본 작품: 최근 7일 안에 본 것, 최근 본 순 */
export function recentSignalIds(items: readonly RecentView[] | undefined, now: number): number[] {
  const since = now - RECENT_DAYS * 86_400_000;
  return (items ?? []).filter((item) => item.viewedAt >= since).map((item) => item.pieceId);
}

export function sameIds(a: readonly number[] | null, b: readonly number[] | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((id, index) => id === b[index]);
}

let pinned: readonly number[] | null = null;
const listeners = new Set<() => void>();

export function subscribePinnedRecent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 정해 둔 목록. 아직 안 정했으면 null */
export function getPinnedRecent(): readonly number[] | null {
  return pinned;
}

/** 목록을 정한다. 바뀌었으면 true */
export function pinRecent(next: readonly number[]): boolean {
  if (sameIds(pinned, next)) return false;
  pinned = next;
  for (const listener of Array.from(listeners)) listener();
  return true;
}
