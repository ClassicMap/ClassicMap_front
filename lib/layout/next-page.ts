/** 끝에서 이만큼 남으면 다음 쪽을 미리 받는다 (px) */
const LOAD_AHEAD_PX = 600;

export interface ScrollExtent {
  /** 보이는 칸의 높이 */
  viewport: number;
  /** 내용 전체의 높이 */
  content: number;
  /** 위에서부터 스크롤한 거리 */
  offset: number;
}

export interface PagedListState {
  hasNextPage: boolean;
  isFetching: boolean;
  isError: boolean;
}

/** 스크롤했을 때: 끝이 가까우면 다음 쪽을 받는다. 실패한 뒤라도 사람이 다시 스크롤하면 부른다 */
export function shouldFetchOnScroll(
  { viewport, content, offset }: ScrollExtent,
  { hasNextPage, isFetching }: PagedListState
): boolean {
  return hasNextPage && !isFetching && viewport + offset >= content - LOAD_AHEAD_PX;
}

/**
 * 스크롤이 없을 때: 더 내려갈 곳이 없으면(받은 쪽이 화면을 다 못 채우면) 다음 쪽을 이어 받는다.
 * 저절로 부르는 길이라 한 번 실패하면 멈춘다. 가려진 화면은 높이가 0 으로 오므로 부르지 않는다
 */
export function shouldFetchToFill(
  { viewport, content, offset }: ScrollExtent,
  { hasNextPage, isFetching, isError }: PagedListState
): boolean {
  if (!hasNextPage || isFetching || isError) return false;
  // 높이는 소수로 재져서 1px 까지는 못 내려가는 것으로 본다
  return viewport > 0 && content > 0 && viewport + offset >= content - 1;
}
