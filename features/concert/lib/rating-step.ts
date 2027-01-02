/** 별점은 0.5점 단위다. 0 은 아직 안 남긴 것 */
export const RATING_STEP = 0.5;
export const MAX_RATING = 5;

/** 한 칸 올리거나 내린 별점. 남긴 별점을 지우는 길은 없어서 0.5점 아래로는 내려가지 않는다 */
export function stepRating(rating: number, direction: 1 | -1): number {
  if (rating <= 0 && direction < 0) return 0;
  return Math.min(MAX_RATING, Math.max(RATING_STEP, rating + direction * RATING_STEP));
}

/** 누른 글쇠로 바뀔 별점. 별점을 옮기는 글쇠가 아니면 null */
export function ratingForKey(rating: number, key: string | undefined): number | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return stepRating(rating, 1);
    case 'ArrowLeft':
    case 'ArrowDown':
      return stepRating(rating, -1);
    case 'Home':
      return RATING_STEP;
    case 'End':
      return MAX_RATING;
    default:
      return null;
  }
}

/** 스크린리더 동작의 방향. 올리기·내리기가 아닌 동작(두 번 두드리기 등)은 null */
export function stepForAction(action: string): 1 | -1 | null {
  if (action === 'increment') return 1;
  if (action === 'decrement') return -1;
  return null;
}
