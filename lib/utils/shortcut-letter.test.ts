import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shortcutLetter } from '@/lib/utils/shortcut-letter';

test('로마자는 대소문자를 가리지 않고 그대로', () => {
  assert.equal(shortcutLetter({ key: 't', code: 'KeyT' }), 't');
  assert.equal(shortcutLetter({ key: 'T', code: 'KeyT' }), 't');
  // 드보락에서 T 를 누르면 글쇠 자리는 K 다
  assert.equal(shortcutLetter({ key: 't', code: 'KeyK' }), 't');
});

test('한글 입력 상태면 글쇠 자리로 읽는다', () => {
  assert.equal(shortcutLetter({ key: 'ㅅ', code: 'KeyT' }), 't');
  assert.equal(shortcutLetter({ key: 'ㄹ', code: 'KeyF' }), 'f');
  assert.equal(shortcutLetter({ key: 'ㅡ', code: 'KeyM' }), 'm');
  assert.equal(shortcutLetter({ key: 'Process', code: 'KeyT' }), 't');
});

test('글자 키가 아니면 null', () => {
  assert.equal(shortcutLetter({ key: ' ', code: 'Space' }), null);
  assert.equal(shortcutLetter({ key: 'ArrowRight', code: 'ArrowRight' }), null);
  assert.equal(shortcutLetter({ key: '1', code: 'Digit1' }), null);
  assert.equal(shortcutLetter({ key: 'Unidentified', code: '' }), null);
});
