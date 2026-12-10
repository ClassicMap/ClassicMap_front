import { useComparePlayer } from '@/lib/player/compare-player-store';
import { partAt } from '@/lib/data/movement-staff';

export interface StaffPlayhead {
  partId: number;
  /** 악장 안에서 지나온 비율(0~1) */
  fraction: number;
}

/**
 * 원본 파일을 작품 창으로 듣는 동안 지금 악장과 그 악장 안 위치.
 * 연주마다 악장 길이가 달라 시각이 아니라 악장 안 비율로 넘긴다(기준 연주 칸에 그대로 얹는다).
 * 재생 위치가 바뀔 때마다 다시 그려지니 이 훅은 재생 머리만 그리는 작은 컴포넌트에서 쓴다
 */
export function useStaffPlayhead(sectorIds: readonly number[]): StaffPlayhead | null {
  const partId = useComparePlayer((state) => {
    const { current, source } = state;
    if (!current || source?.kind !== 'file' || source.window.kind !== 'work') return null;
    if (!sectorIds.includes(current.sectorId)) return null;
    return partAt(current.media?.parts ?? [], state.sourceSec * 1000);
  });
  // 칸 폭이 수백 px 라 천 분의 일 단위면 충분하고, 그보다 잘게 다시 그리지 않는다
  const permille = useComparePlayer((state) => {
    if (partId === null) return 0;
    const part = state.current?.media?.parts.find((item) => item.partId === partId);
    if (!part || part.endMs <= part.startMs) return 0;
    const fraction = (state.sourceSec * 1000 - part.startMs) / (part.endMs - part.startMs);
    return Math.round(Math.min(1, Math.max(0, fraction)) * 1000);
  });
  return partId === null ? null : { partId, fraction: permille / 1000 };
}
