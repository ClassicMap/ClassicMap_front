/** 구간 하나와 그 구간의 대표 연주자 */
export interface SectionCast {
  id: number;
  /** 최상위 악장. 악장에 걸리지 않은 구간이면 null */
  partId: number | null;
  /** 전곡 구간인지 */
  whole: boolean;
  artistIds: readonly number[];
}

/**
 * 고른 구간과 같은 악장의 구간들(고른 구간 포함, 받은 순서). 구간마다 연주자가 다를 때만 돌려주고,
 * 연주자가 모두 같으면(도입부·클라이맥스) 오선의 칸·띠로 충분하니 빈 목록이다.
 *
 * 라흐마니노프 3번 1악장 카덴차는 판이 둘이라 한 연주자는 한 구간에만 있다. 구간 하나만 보이면
 * 나머지 연주자는 이 악장에 없는 것처럼 보인다
 */
export function splitMovementSections(
  sections: readonly SectionCast[],
  activeId: number | undefined
): number[] {
  const active = sections.find((section) => section.id === activeId);
  if (!active || active.whole || active.partId === null) return [];
  const same = sections.filter((section) => !section.whole && section.partId === active.partId);
  const everyone = new Set(same.flatMap((section) => section.artistIds));
  // 어느 구간을 골라도 같은 답이 나오게, 고른 구간이 아니라 악장 전체를 기준으로 본다
  const split = same.some((section) => new Set(section.artistIds).size < everyone.size);
  return split ? same.map((section) => section.id) : [];
}
