/**
 * 웹에 올린 원격 설정(`public/app-config.json`). 스토어 앱을 다시 내지 않고 재생 방식을 되돌리는 스위치를 담는다.
 * 한 번 실행에 한 번만 받아 여러 스위치가 같이 쓴다. 받지 못하거나 3초 안에 오지 않으면 null
 */
const CONFIG_URL = 'https://kang1027.com/classicmap/app-config.json';
const TIMEOUT_MS = 3000;

let request: Promise<Record<string, unknown> | null> | null = null;

export function loadAppConfig(): Promise<Record<string, unknown> | null> {
  request ??= (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      // 앞단 캐시를 건너뛰어 바꾼 값이 바로 닿게 한다
      const response = await fetch(`${CONFIG_URL}?t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const body: unknown = await response.json();
      return body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null;
    } catch {
      // 오프라인이거나 늦으면 다음 실행에
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();
  return request;
}

/** 시험용: 받은 설정을 잊는다 */
export function resetAppConfigForTest() {
  request = null;
}
