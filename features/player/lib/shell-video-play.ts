/** 셸 <video> 에서 쓰는 만큼만 */
type WebVideo = Pick<HTMLVideoElement, 'error' | 'load' | 'play'>;

/**
 * 웹 셸 영상을 튼다. 못 받은 영상(`error`)은 play 만으로 다시 받지 않아 ▶ 가 먹지 않으므로 같은 주소를 새로 싣고 튼다.
 * 새로 실으면 브라우저가 0초를 먼저 알리므로, 그 전에 `beforeReload` 로 위치 받기를 막는다
 */
export function playShellVideo(video: WebVideo, beforeReload: () => void): Promise<void> {
  if (video.error) {
    beforeReload();
    video.load();
  }
  return video.play();
}
