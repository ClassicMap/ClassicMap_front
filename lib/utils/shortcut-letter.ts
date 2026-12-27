/**
 * 글자 단축키로 누른 글자(소문자). 한글 입력 상태면 T 를 눌러도 `key` 가 'ㅅ' 로 와서 단축키가 먹지 않는다.
 * `key` 가 로마자면 그대로 쓰고(드보락 같은 자판을 지킨다), 아니면 글쇠 자리(`code`)로 읽는다. 글자 키가 아니면 null
 */
export function shortcutLetter(event: Pick<KeyboardEvent, 'key' | 'code'>): string | null {
  if (/^[a-z]$/i.test(event.key)) return event.key.toLowerCase();
  const place = /^Key([A-Z])$/.exec(event.code);
  return place ? place[1].toLowerCase() : null;
}
