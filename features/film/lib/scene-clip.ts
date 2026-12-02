/** YouTube 임베드가 요청 출처(referrer)로 쓸 주소. 없으면 일부 영상이 재생 오류(153)를 낸다 */
export const SCENE_EMBED_ORIGIN = 'https://kang1027.com';

/**
 * 장면 클립 임베드 주소. 시작 초부터 틀고, 끝나면 다른 영상 추천 대신 같은 채널 영상만 보인다.
 * 쿠키 없는 도메인을 써서 누르기 전에는 YouTube 가 기록을 남기지 않는다
 */
export function sceneEmbedUrl(videoId: string, startSec: number, autoplay: boolean): string {
  const params = new URLSearchParams({
    rel: '0',
    playsinline: '1',
    modestbranding: '1',
    origin: SCENE_EMBED_ORIGIN,
  });
  if (startSec > 0) params.set('start', String(Math.floor(startSec)));
  if (autoplay) params.set('autoplay', '1');
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}
