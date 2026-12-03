// 테스트용 API 클라이언트. 요청은 전역 fetch 로 보내 테스트가 fetch 를 바꿔 응답을 정한다
export const API_BASE_URL = 'http://test.local/api';
export function authenticatedFetch(url, init) {
  return fetch(url, init);
}
