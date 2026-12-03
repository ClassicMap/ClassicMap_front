/**
 * 곡 끝 페이드아웃. 이어 듣다가(자동 재생·전체 화면·미니 플레이어) 클립이 뚝 끊기며 다음 곡으로 넘어가지 않게
 * 끝나기 조금 전부터 소리를 줄인다. 다음 곡은 원래 소리로 시작한다.
 * 소리 크기를 언제 걸고 푸는지는 재생 스토어(compare-player-store)가 정하고, 여기는 계산만 한다
 */

/** 끝에서 이만큼(초) 전부터 줄인다 */
export const END_FADE_SEC = 2;

/** 이보다 짧은 클립은 줄이지 않는다(곡 대부분이 페이드가 된다) */
export const END_FADE_MIN_DURATION_SEC = END_FADE_SEC * 4;

/** 위치가 한 번에 이보다 많이 움직였으면 재생이 아니라 옮긴 것으로 본다 */
const NATURAL_STEP_SEC = 2;

/** 끝 페이드 구간에 들어와 있는지 */
export function inEndFadeWindow(current: number, duration: number): boolean {
  return (
    Number.isFinite(current) &&
    Number.isFinite(duration) &&
    duration >= END_FADE_MIN_DURATION_SEC &&
    current >= duration - END_FADE_SEC
  );
}

/**
 * 지금 위치에서 걸 소리 배율(0~1). 구간 밖이면 1.
 * 남은 비율의 제곱으로 줄인다. 그대로(직선) 줄이면 귀에는 끝 무렵에 한꺼번에 꺼지는 것처럼 들린다
 */
export function endFadeGain(current: number, duration: number): number {
  if (!inEndFadeWindow(current, duration)) return 1;
  const ratio = Math.max(0, Math.min(1, (duration - current) / END_FADE_SEC));
  return ratio * ratio;
}

/**
 * 재생이 이어지다가 이번 알림에서 끝 구간에 들어왔는지. 사용자가 끝 근처로 옮겨 들어온 경우(한 번에 크게 움직임,
 * 이미 구간 안에서 시작)는 아니다. 그때는 끝을 들으려고 옮긴 것이라 줄이지 않는다
 */
export function enteredEndFade(previous: number, current: number, duration: number): boolean {
  if (!inEndFadeWindow(current, duration) || inEndFadeWindow(previous, duration)) return false;
  const step = current - previous;
  return step > 0 && step <= NATURAL_STEP_SEC;
}
