/** 앱 플레이어(`comparePlayer.select`)에 넘길 시작 자리. 비어 있으면 앱 플레이어가 듣던 자리·기억해 둔 자리를 그대로 쓴다 */
export interface HandOffStart {
  /** 클립 1:1: 띠(클립) 시작부터 잰 초 */
  startAt?: number;
  /** 전곡 1:1: 원본 좌표 초 */
  fromSourceSec?: number;
}

/**
 * 1:1 에서 나갈 때 듣던 쪽을 어디서 이을지.
 * - 그 쪽 영상이 아직 안 실렸으면(`position` 이 null) 영상의 0초는 듣던 자리가 아니라 넘기지 않는다
 * - 소리가 아직 앱 플레이어에서 나면(넘겨받는 중) 앱 플레이어가 더 나아가 있으니 역시 넘기지 않는다
 * @param position 그 쪽 1:1 영상의 위치(전곡이면 악장 창 안 초, 클립이면 클립 초)
 * @param windowStartSec 전곡이면 악장 창 시작(원본 좌표 초), 클립이면 null
 */
export function handOffStart(
  position: number | null,
  windowStartSec: number | null,
  shellSounding: boolean
): HandOffStart {
  if (position === null || shellSounding) return {};
  return windowStartSec === null
    ? { startAt: position }
    : { fromSourceSec: windowStartSec + position };
}
