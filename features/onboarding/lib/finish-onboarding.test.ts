/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { finishOnboarding } from '@/features/onboarding/lib/finish-onboarding';

/** 일어난 일을 차례로 적는다 */
async function run(options: { closing: boolean; saveFails: boolean }): Promise<string[]> {
  const seen: string[] = [];
  await finishOnboarding({
    closing: options.closing,
    save: async () => {
      seen.push('저장');
      if (options.saveFails) throw new Error('연결 끊김');
    },
    onSaveFailed: () => seen.push('실패 알림'),
    leave: () => seen.push('나감'),
  });
  return seen;
}

test('닫기는 저장이 실패해도 알린 뒤 나간다', async () => {
  assert.deepEqual(await run({ closing: true, saveFails: true }), ['저장', '실패 알림', '나감']);
});

test('시작하기는 저장이 실패하면 남아서 다시 누를 수 있다', async () => {
  assert.deepEqual(await run({ closing: false, saveFails: true }), ['저장', '실패 알림']);
});

test('저장되면 어느 쪽이든 알림 없이 나간다', async () => {
  assert.deepEqual(await run({ closing: true, saveFails: false }), ['저장', '나감']);
  assert.deepEqual(await run({ closing: false, saveFails: false }), ['저장', '나감']);
});
