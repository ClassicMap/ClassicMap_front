/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resultWithoutSession } from '@/features/auth/lib/social-login-result';

test('창을 스스로 닫았으면 조용히 끝낸다', () => {
  assert.equal(resultWithoutSession('cancel'), 'cancel');
  assert.equal(resultWithoutSession('dismiss'), 'cancel');
});

test('로그인하고 돌아왔는데 세션이 없으면 오류로 알린다', () => {
  assert.equal(resultWithoutSession('success'), 'error');
  assert.equal(resultWithoutSession('locked'), 'error');
  assert.equal(resultWithoutSession(undefined), 'error');
});
