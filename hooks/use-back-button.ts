/**
 * 스택 화면의 뒤로 단추를 보일지. 웹·앱 모두 보인다(앱은 밀기·시스템 뒤로와 함께 쓴다).
 * 누르면 뒤에 화면이 있으면 그리로, 없으면 각 화면의 기본 화면으로 간다.
 * 플랫폼마다 숨길 일이 다시 생기면 여기서 정한다.
 */
export function useStackBackButtonVisible(): boolean {
  return true;
}
