// 전곡 파일 키 규칙. 서버와 build-media.mjs 가 같이 쓴다. 환경 변수를 읽지 않는다.

// {videoId}.{sha256 앞 12자}.{profile}.mp4. 점·빗금이 프로필에 들어갈 수 없어 경로를 벗어날 수 없다.
export const MEDIA_KEY_PATTERN = /^[A-Za-z0-9_-]{11}\.[0-9a-f]{12}\.v[0-9a-z-]+\.mp4$/;

export function mediaMetadataKey(storageKey) {
  return storageKey.replace(/\.mp4$/, '.metadata.json');
}
