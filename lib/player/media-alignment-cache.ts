import type { MediaAlignmentSet } from '@/types/models';

/**
 * 재생 스토어가 연주자를 바꿀 때 쓸 전곡 악장 정렬 지도. 스토어는 화면 밖이라 직접 받지 않고,
 * 전곡 모드인 비교 화면이 받은 지도(`useMediaAlignments`)를 여기 적어 둔다. 없으면 악장 안 비율로 맞춘다
 */
const cache = new Map<number, MediaAlignmentSet>();

export function rememberMediaAlignments(set: MediaAlignmentSet): void {
  cache.set(set.pieceId, set);
}

export function mediaAlignmentsOf(pieceId: number): MediaAlignmentSet | null {
  return cache.get(pieceId) ?? null;
}
