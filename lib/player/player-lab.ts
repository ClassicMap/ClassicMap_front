/**
 * 재생 시험용 덮어쓰기. 개발 빌드(`__DEV__`)나 `EXPO_PUBLIC_PLAYER_LAB=1` 로 만든 빌드에서만 읽고,
 * 운영 빌드에서는 늘 비어 있다. 웹은 주소 쿼리로 준다(앱을 켤 때 한 번 읽는다).
 * - `?fullMedia=on|off`: 원본 파일 재생 스위치(`EXPO_PUBLIC_FULL_MEDIA` 와 같다)
 * - `?clipFade=0.8`: 클립 끝 페이드 길이(초). 「지금 2초 / 새 안 0.8초」를 들어 비교할 때
 */
export interface PlayerLab {
  fullMedia: 'on' | 'off' | null;
  clipFadeSec: number | null;
}

function labEnabled(): boolean {
  const dev = typeof __DEV__ !== 'undefined' && __DEV__;
  return dev || process.env.EXPO_PUBLIC_PLAYER_LAB === '1';
}

function readQuery(): URLSearchParams | null {
  // 앱에는 window.location 이 없다(웹만 쿼리를 읽는다). 테스트가 react-native 없이 읽을 수 있게 Platform 을 쓰지 않는다
  if (typeof window === 'undefined' || typeof window.location?.search !== 'string') return null;
  try {
    return new URLSearchParams(window.location.search);
  } catch {
    return null;
  }
}

function readLab(): PlayerLab {
  const empty: PlayerLab = { fullMedia: null, clipFadeSec: null };
  if (!labEnabled()) return empty;
  const query = readQuery();
  if (!query) return empty;
  const fullMedia = query.get('fullMedia');
  const fade = Number(query.get('clipFade'));
  return {
    fullMedia: fullMedia === 'on' || fullMedia === '1' ? 'on' : fullMedia === 'off' ? 'off' : null,
    clipFadeSec:
      query.has('clipFade') && Number.isFinite(fade) && fade >= 0 && fade <= 10 ? fade : null,
  };
}

export const playerLab: PlayerLab = readLab();
