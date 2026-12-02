/**
 * TMDB 이미지 주소. 서버는 파일 경로("/abc.jpg")만 주고 크기는 화면이 고른다.
 * 서버에 사본을 두지 않고 image.tmdb.org 에서 바로 그린다(TMDB 약관상 오래 쌓아 두지 않는다).
 */
export type TmdbImageSize = 'w92' | 'w154' | 'w185' | 'w342' | 'w500' | 'w780';

export function tmdbImageUrl(path: string | null | undefined, size: TmdbImageSize): string | null {
  if (!path || !path.startsWith('/')) return null;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

/** 칸 너비(점)에 맞는 포스터 크기. 화면 밀도를 생각해 칸의 두 배쯤 되는 것을 고른다 */
export function tmdbPosterSize(width: number): TmdbImageSize {
  if (width <= 48) return 'w92';
  if (width <= 80) return 'w154';
  if (width <= 96) return 'w185';
  if (width <= 176) return 'w342';
  return 'w500';
}
