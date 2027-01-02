/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { translateClerkError } from '@/features/auth/lib/error-translator';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

test('유출된 비밀번호라고 거절되면 까닭을 우리말로 알린다', () => {
  assert.equal(
    translateClerkError(
      'Password has been found in an online data breach. For account safety, please use a different password.'
    ),
    '유출된 적 있는 비밀번호예요. 다른 비밀번호로 바꿔 주세요.'
  );
});

for (const form of ['sign-up-form', 'reset-password-form']) {
  test(`${form}: 유출 비밀번호 오류를 건너뛰지 않는다`, () => {
    // 건너뛰면 가입은 엉뚱한 안내가, 재설정은 빈 칸이 나온다. 시험 고리가 .tsx 를 그리지 못해 글로 확인한다
    const source = readFileSync(`${ROOT}features/auth/components/${form}.tsx`, 'utf8');
    assert.match(source, /translateClerkError\(/);
    assert.doesNotMatch(source, /data breach/i);
  });
}

test('재확인 요구를 영어 그대로 보이지 않는다', () => {
  assert.equal(
    translateClerkError('Reverification required'),
    '보안을 위해 로그아웃했다가 다시 로그인한 뒤 바꿔 주세요.'
  );
});
